import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Minus, Plus, Trash2, Trophy, Wrench, X } from "lucide-react";
import type { Match, Phase, Team } from "@/lib/lol/types";
import { MatchCard } from "./match-card";
import { TeamLogo } from "./team-logo";
import { useStore } from "@/lib/lol/store";
import {
  applyBracketOp,
  rebuildFromSpec,
  specFromMatches,
  type BracketOp,
} from "@/lib/lol/bracket-edit";

const COL_W = 248;
const COL_GAP = 56;
const CARD_H = 84;
const ROW_GAP = 18;

interface PositionedMatch {
  match: Match;
  colIdx: number;
  x: number;
  y: number;
}

interface TreeColumn {
  key: string;
  title: string;
  side: "upper" | "lower" | "grand";
  roundIdx: number;
  matches: Match[];
}

/**
 * Calcula posições (x, y) dinâmicas para qualquer quantidade de times/rodadas,
 * centralizando cada confronto exatamente entre os dois confrontos que o alimentam.
 */
function layoutBracketTree(columns: TreeColumn[]): {
  nodes: PositionedMatch[];
  nodeById: Map<string, PositionedMatch>;
  totalWidth: number;
  totalHeight: number;
} {
  const nodes: PositionedMatch[] = [];
  const nodeById = new Map<string, PositionedMatch>();
  const pitch = CARD_H + ROW_GAP;

  for (let colIdx = 0; colIdx < columns.length; colIdx++) {
    const col = columns[colIdx];
    const x = colIdx * (COL_W + COL_GAP);
    const prevColNodes = nodes.filter((n) => n.colIdx === colIdx - 1);
    let lastBottom = -ROW_GAP;

    col.matches.forEach((m, slotIdx) => {
      let y: number;
      if (colIdx === 0) {
        y = slotIdx * pitch;
      } else {
        // Procura partidas da coluna anterior que apontam para este confronto
        const feeders = prevColNodes.filter((n) => n.match.nextMatchId === m.id);
        if (feeders.length >= 2) {
          const minY = Math.min(...feeders.map((f) => f.y));
          const maxY = Math.max(...feeders.map((f) => f.y));
          y = (minY + maxY) / 2;
        } else if (feeders.length === 1) {
          y = feeders[0].y;
        } else if (prevColNodes.length === col.matches.length * 2 && prevColNodes[slotIdx * 2 + 1]) {
          // Fallback geométrico para chaves padrão 2-para-1 sem nextMatchId explícito
          y = (prevColNodes[slotIdx * 2].y + prevColNodes[slotIdx * 2 + 1].y) / 2;
        } else if (prevColNodes.length === col.matches.length && prevColNodes[slotIdx]) {
          // Alinhamento 1-para-1 (ex: rodadas pares da chave inferior)
          y = prevColNodes[slotIdx].y;
        } else {
          y = slotIdx * pitch;
        }

        // Garante que dois cards na mesma coluna nunca se sobreponham
        if (y < lastBottom + ROW_GAP) {
          y = lastBottom + ROW_GAP;
        }
      }

      const pos: PositionedMatch = { match: m, colIdx, x, y };
      nodes.push(pos);
      nodeById.set(m.id, pos);
      lastBottom = y + CARD_H;
    });
  }

  const totalWidth =
    columns.length > 0 ? columns.length * COL_W + (columns.length - 1) * COL_GAP : 0;
  const maxY = nodes.reduce((acc, n) => Math.max(acc, n.y + CARD_H), 0);
  const totalHeight = Math.max(CARD_H, maxY);

  return { nodes, nodeById, totalWidth, totalHeight };
}

function ToolBtn({
  onClick,
  label,
  children,
  danger,
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-mono font-bold uppercase tracking-wider transition ${
        danger
          ? "border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/25"
          : "border-white/15 bg-white/5 text-bone/90 hover:border-gold/50 hover:text-gold"
      }`}
    >
      {children}
    </button>
  );
}

function BracketNode({
  match,
  teamById,
  selected,
  isFinal,
  onClick,
}: {
  match: Match;
  teamById: Map<string, Team>;
  selected: boolean;
  isFinal: boolean;
  onClick: () => void;
}) {
  const teamA = match.teamAId ? teamById.get(match.teamAId) : undefined;
  const teamB = match.teamBId ? teamById.get(match.teamBId) : undefined;
  const decided = !!match.winnerId;
  const wonA = decided && match.winnerId === match.teamAId;
  const wonB = decided && match.winnerId === match.teamBId;
  const lostA = decided && !!match.teamAId && !wonA;
  const lostB = decided && !!match.teamBId && !wonB;

  const renderRow = (
    team: Team | undefined,
    score: number | undefined,
    won: boolean,
    lost: boolean,
    isTop: boolean,
  ) => (
    <div
      className={`flex h-[41px] items-center justify-between gap-2 px-3 transition-colors ${
        isTop ? "border-b border-white/[0.07]" : ""
      } ${
        won
          ? "bg-white/[0.06] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.28)]"
          : lost
            ? "bg-transparent text-white/35 opacity-55 grayscale"
            : "bg-transparent text-white/90"
      }`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        {team ? (
          <TeamLogo team={team} size={20} className="shrink-0" />
        ) : (
          <span className="grid h-5 w-5 shrink-0 place-items-center font-mono text-sm font-bold text-white/30">
            ?
          </span>
        )}
        <span
          className={`truncate text-[13px] tracking-tight ${
            team ? (won ? "font-semibold text-white" : "font-medium") : "font-mono text-white/35"
          }`}
        >
          {team ? team.name : "TBD"}
        </span>
      </div>
      {decided && typeof score === "number" ? (
        <span
          className={`font-mono text-xs font-bold tabular-nums ${
            won ? "text-white" : "text-white/35"
          }`}
        >
          {score}
        </span>
      ) : null}
    </div>
  );

  return (
    <button
      type="button"
      onClick={onClick}
      style={{ width: COL_W, height: CARD_H }}
      className={`group relative flex flex-col overflow-hidden rounded-[6px] border text-left transition-all duration-150 ${
        selected
          ? "border-red-500 bg-[#12141c] shadow-[0_0_18px_-4px_rgba(239,68,68,0.65)]"
          : isFinal
            ? "border-white/15 bg-[#0e1017] hover:border-red-500/70 hover:bg-[#131620] hover:shadow-[0_0_20px_-6px_rgba(239,68,68,0.45)]"
            : "border-white/[0.08] bg-[#0b0d13] hover:border-red-500/60 hover:bg-[#11141d] hover:shadow-[0_0_16px_-6px_rgba(239,68,68,0.35)]"
      }`}
    >
      {renderRow(teamA, match.scoreA, wonA, lostA, true)}
      {renderRow(teamB, match.scoreB, wonB, lostB, false)}
      {/* Indicador discreto de série (BO3/BO5) no hover quando ainda não decidida */}
      {!decided && teamA && teamB ? (
        <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded bg-red-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-red-400 opacity-0 ring-1 ring-red-500/35 transition-opacity group-hover:opacity-100">
          MD{match.bestOf ?? 3}
        </span>
      ) : null}
    </button>
  );
}

function BracketTreeSection({
  label,
  accent,
  columns,
  teamById,
  selectedId,
  editing,
  columnTools,
  onSelectMatch,
}: {
  label?: string;
  accent?: "red" | "gold";
  columns: TreeColumn[];
  teamById: Map<string, Team>;
  selectedId: string | null;
  editing: boolean;
  columnTools: (side: "upper" | "lower", index: number, name: string) => React.ReactNode;
  onSelectMatch: (matchId: string) => void;
}) {
  const { nodes, nodeById, totalWidth, totalHeight } = useMemo(
    () => layoutBracketTree(columns),
    [columns],
  );

  // Calcula os conectores ortogonais entre colunas adjacentes desta árvore
  const connectors = useMemo(() => {
    const lines: Array<{ id: string; d: string; active: boolean; x2: number; y2: number }> = [];
    for (const src of nodes) {
      const dstId = src.match.nextMatchId;
      if (!dstId) continue;
      const dst = nodeById.get(dstId);
      if (!dst || dst.colIdx <= src.colIdx) continue;

      const x1 = src.x + COL_W;
      const y1 = src.y + CARD_H / 2;
      const x2 = dst.x;
      const y2 = dst.y + CARD_H / 2;
      const mx = x1 + Math.min(COL_GAP / 2, (x2 - x1) / 2);
      const d = `M ${x1} ${y1} H ${mx} V ${y2} H ${x2}`;
      lines.push({
        id: `${src.match.id}->${dst.match.id}`,
        d,
        active: !!src.match.winnerId,
        x2,
        y2,
      });
    }
    return lines;
  }, [nodes, nodeById]);

  if (columns.length === 0) return null;

  return (
    <div className="space-y-4">
      {label ? (
        <div className="flex items-center gap-2.5">
          <span
            className={`h-2 w-2 rounded-full ${
              accent === "gold"
                ? "bg-gold shadow-[0_0_8px_rgba(234,179,8,0.8)]"
                : "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.85)]"
            }`}
          />
          <h3 className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-white/75">
            {label}
          </h3>
          <div className="h-px flex-1 bg-gradient-to-r from-white/15 to-transparent" />
        </div>
      ) : null}

      <div className="overflow-x-auto pb-2">
        <div style={{ width: totalWidth }} className="space-y-5">
          {/* Cabeçalhos das rodadas em pílulas escuras foscas */}
          <div className="flex items-start" style={{ gap: COL_GAP }}>
            {columns.map((col) => (
              <div key={col.key} style={{ width: COL_W }} className="shrink-0 space-y-2">
                <div className="rounded-lg border border-white/[0.07] bg-[#10121a] px-3 py-2.5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
                  <span className="font-display text-sm font-bold tracking-wide text-white">
                    {col.title}
                  </span>
                </div>
                {editing && (col.side === "upper" || col.side === "lower")
                  ? columnTools(col.side, col.roundIdx, col.title)
                  : null}
              </div>
            ))}
          </div>

          {/* Canvas posicionado com SVG ortogonal atrás dos cards */}
          <div className="relative" style={{ width: totalWidth, height: totalHeight }}>
            <svg
              width={totalWidth}
              height={totalHeight}
              className="pointer-events-none absolute inset-0 overflow-visible"
            >
              {connectors.map((c) => (
                <g key={c.id}>
                  <path
                    d={c.d}
                    fill="none"
                    stroke={c.active ? "#ef4444" : "rgba(239, 68, 68, 0.42)"}
                    strokeWidth={c.active ? 2 : 1.5}
                    strokeLinejoin="miter"
                    style={
                      c.active
                        ? { filter: "drop-shadow(0 0 4px rgba(239,68,68,0.55))" }
                        : undefined
                    }
                  />
                  {c.active ? (
                    <circle cx={c.x2} cy={c.y2} r={2.5} fill="#ef4444" />
                  ) : null}
                </g>
              ))}
            </svg>

            {nodes.map(({ match, x, y }) => (
              <div
                key={match.id}
                style={{
                  position: "absolute",
                  left: x,
                  top: y,
                }}
              >
                <BracketNode
                  match={match}
                  teamById={teamById}
                  selected={selectedId === match.id}
                  isFinal={match.bracketSide === "grand" || match.bracketSide === "reset"}
                  onClick={() => onSelectMatch(match.id)}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function BracketView({
  championshipId,
  teams,
  phase,
  allTeams,
}: {
  championshipId: string;
  /** Times da série a que esta fase pertence — nunca mistura divisões. */
  teams: Team[];
  phase: Phase;
  /** Times arquivados (exibição de confrontos antigos). */
  allTeams?: Team[];
}) {
  const { updateChampionship } = useStore();
  const [editing, setEditing] = useState(false);
  const [openMatchId, setOpenMatchId] = useState<string | null>(null);

  const teamById = useMemo(
    () => new Map([...(allTeams ?? []), ...teams].map((t) => [t.id, t] as const)),
    [teams, allTeams],
  );

  const run = (op: BracketOp) => {
    updateChampionship(championshipId, (c) => {
      const inSerieB = c.serieB?.phases.some((p) => p.id === phase.id);
      const applyOp = (phases: Phase[]): Phase[] =>
        phases.map((p): Phase => {
          if (p.id !== phase.id) return p;
          const spec = applyBracketOp(specFromMatches(p.matches), op);
          return {
            ...p,
            config:
              p.config.kind === "bracket"
                ? { ...p.config, mode: "custom", custom: spec }
                : p.config,
            matches: rebuildFromSpec(spec, p.matches),
          };
        });
      if (inSerieB && c.serieB) {
        return { ...c, serieB: { ...c.serieB, phases: applyOp(c.serieB.phases) } };
      }
      return { ...c, phases: applyOp(c.phases) };
    });
  };

  const visible = phase.matches.filter((m) => !m.bye);
  const upper = visible.filter((m) => (m.bracketSide ?? "upper") === "upper");
  const lower = visible.filter((m) => m.bracketSide === "lower");
  const grand = visible.filter(
    (m) => m.bracketSide === "grand" || m.bracketSide === "reset",
  );
  const hasGrand = phase.matches.some((m) => m.bracketSide === "grand");
  const hasReset = phase.matches.some((m) => m.bracketSide === "reset");
  const isDoubleElim = lower.length > 0;

  const upperRounds = Array.from(new Set(upper.map((m) => m.round ?? 0))).sort((a, b) => a - b);
  const lowerRounds = Array.from(new Set(lower.map((m) => m.round ?? 0))).sort((a, b) => a - b);
  const isEmpty = phase.matches.length === 0;

  const defaultRoundName = (r: number, total: number, side: "upper" | "lower") => {
    if (side === "upper") {
      const remaining = total - r;
      if (!isDoubleElim && !hasGrand) {
        if (remaining === 1) return "Grande Final";
        if (remaining === 2) return "Semifinais";
        if (remaining === 3) return "Quartas de Final";
        if (remaining === 4) return "Oitavas de Final";
      } else {
        if (remaining === 1) return isDoubleElim ? "Final Superior" : "Semifinais";
        if (remaining === 2) return isDoubleElim ? "Semi Superior" : "Quartas de Final";
        if (remaining === 3) return isDoubleElim ? "Quartas Superior" : "Oitavas de Final";
      }
      return `Rodada ${r + 1}`;
    }
    const remL = total - r;
    if (remL === 1) return "Final Inferior";
    if (remL === 2) return "Semi Inferior";
    return `Chave Inferior R${r + 1}`;
  };

  // Monta colunas da Chave Superior (em eliminação simples, incorpora Grande Final na mesma árvore contínua!)
  const upperColumns: TreeColumn[] = upperRounds.map((r, i) => {
    const rm = upper
      .filter((m) => (m.round ?? 0) === r)
      .sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
    return {
      key: `u-${r}`,
      title: rm[0]?.roundName ?? defaultRoundName(i, upperRounds.length, "upper"),
      side: "upper",
      roundIdx: i,
      matches: rm,
    };
  });

  if (!isDoubleElim && grand.length > 0) {
    grand.forEach((gm, gi) => {
      upperColumns.push({
        key: `g-${gm.id}`,
        title: gm.roundName ?? (gm.bracketSide === "reset" ? "Bracket Reset" : "Grande Final"),
        side: "grand",
        roundIdx: gi,
        matches: [gm],
      });
    });
  }

  const lowerColumns: TreeColumn[] = lowerRounds.map((r, i) => {
    const rm = lower
      .filter((m) => (m.round ?? 0) === r)
      .sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
    return {
      key: `l-${r}`,
      title: rm[0]?.roundName ?? defaultRoundName(i, lowerRounds.length, "lower"),
      side: "lower",
      roundIdx: i,
      matches: rm,
    };
  });

  // Em eliminação dupla, Grande Final (+ Reset) aparece como bloco final conectado à direita
  const grandColumns: TreeColumn[] =
    isDoubleElim && grand.length > 0
      ? grand.map((gm, gi) => ({
          key: `gf-${gm.id}`,
          title: gm.roundName ?? (gm.bracketSide === "reset" ? "Bracket Reset" : "Grande Final"),
          side: "grand" as const,
          roundIdx: gi,
          matches: [gm],
        }))
      : [];

  const openMatch = openMatchId ? phase.matches.find((m) => m.id === openMatchId) ?? null : null;
  const nextUnplayedMatch = openMatch
    ? visible.find(
        (m) => m.id !== openMatch.id && m.teamAId && m.teamBId && !m.winnerId,
      ) ?? null
    : null;

  useEffect(() => {
    if (!openMatch) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMatchId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openMatch]);

  const columnTools = (side: "upper" | "lower", index: number, name: string) =>
    editing ? (
      <div className="flex flex-wrap items-center gap-1 rounded-md border border-white/10 bg-black/40 p-1.5">
        <input
          defaultValue={name}
          aria-label="Nome da rodada"
          onBlur={(e) => {
            if (e.target.value.trim() && e.target.value !== name)
              run({ type: "renameRound", side, round: index, name: e.target.value });
          }}
          className="w-full rounded border border-white/15 bg-[#0b0d13] px-2 py-1 text-[11px] font-mono text-bone outline-none focus:border-red-500/70"
        />
        <ToolBtn label="Adicionar confronto" onClick={() => run({ type: "addMatch", side, round: index })}>
          <Plus className="h-3 w-3" /> Vaga
        </ToolBtn>
        <ToolBtn label="Remover confronto" onClick={() => run({ type: "removeMatch", side, round: index })}>
          <Minus className="h-3 w-3" />
        </ToolBtn>
        <ToolBtn
          danger
          label="Remover rodada"
          onClick={() => run({ type: "removeRound", side, round: index })}
        >
          <Trash2 className="h-3 w-3" />
        </ToolBtn>
      </div>
    ) : null;

  const openModal =
    openMatch && typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[3px] animate-in fade-in duration-150"
            onClick={() => setOpenMatchId(null)}
          >
            <div
              className="w-full max-w-xl space-y-3 rounded-xl border border-red-500/35 bg-[#0a0c12] p-4 shadow-[0_0_40px_-10px_rgba(239,68,68,0.4)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-red-400" />
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-white/85">
                    {openMatch.roundName ?? "Playoffs"} · MD{openMatch.bestOf ?? 3}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {nextUnplayedMatch ? (
                    <button
                      type="button"
                      onClick={() => setOpenMatchId(nextUnplayedMatch.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-red-500/40 bg-red-500/10 px-2.5 py-1 font-mono text-[11px] font-bold text-red-300 transition hover:bg-red-500/20"
                    >
                      Próxima partida
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setOpenMatchId(null)}
                    aria-label="Fechar partida"
                    className="rounded-lg p-1 text-white/50 transition hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <MatchCard
                championshipId={championshipId}
                teams={teams}
                allTeams={allTeams}
                phaseId={phase.id}
                match={openMatch}
              />
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#06070b] p-5 shadow-2xl">
      {/* Glow tecnológico discreto no fundo */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(239,68,68,0.06),transparent_50%),radial-gradient(ellipse_at_bottom_right,rgba(255,255,255,0.025),transparent_55%)]" />

      <div className="relative space-y-6">
        {/* Barra superior minimalista */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-white/55">
            <span className="h-2 w-2 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]" />
            <span>
              {isDoubleElim ? "Chaveamento · Eliminação Dupla" : "Chaveamento · Mata-Mata"}
            </span>
            <span className="text-white/25">·</span>
            <span className="text-white/40">Clique em um confronto para simular</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider transition ${
                editing
                  ? "border-red-500 bg-red-500 text-white"
                  : "border-white/15 bg-white/[0.04] text-white/80 hover:border-red-500/60 hover:text-white"
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              {editing ? "Concluir edição" : "Editar chave"}
            </button>
            {editing ? (
              <>
                <ToolBtn label="Nova rodada superior" onClick={() => run({ type: "addRound", side: "upper" })}>
                  <Plus className="h-3 w-3" /> Rodada superior
                </ToolBtn>
                <ToolBtn label="Nova rodada inferior" onClick={() => run({ type: "addRound", side: "lower" })}>
                  <Plus className="h-3 w-3" /> Rodada inferior
                </ToolBtn>
                <ToolBtn label="Grande final" onClick={() => run({ type: "toggleGrandFinal" })}>
                  {hasGrand ? "Remover grande final" : "Grande final"}
                </ToolBtn>
                {hasGrand ? (
                  <ToolBtn label="Reset da chave" onClick={() => run({ type: "toggleReset" })}>
                    {hasReset ? "Remover reset" : "Reset da chave"}
                  </ToolBtn>
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        {isEmpty ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-black/40 px-6 py-12 text-center">
            <h2 className="font-display text-2xl font-bold uppercase tracking-widest text-white">
              Playoff vazio
            </h2>
            <p className="mt-2 text-xs text-white/55">
              Ative “Editar chave” e adicione as rodadas que quiser montar.
            </p>
            {!editing ? (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="mt-5 inline-flex items-center gap-2 rounded-md border border-red-500/60 bg-red-500/15 px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-red-200 hover:bg-red-500/25"
              >
                <Wrench className="h-4 w-4" /> Começar a montar
              </button>
            ) : (
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <ToolBtn label="Criar primeira rodada superior" onClick={() => run({ type: "addRound", side: "upper" })}>
                  <Plus className="h-3 w-3" /> Primeiro confronto superior
                </ToolBtn>
                <ToolBtn label="Criar primeira rodada inferior" onClick={() => run({ type: "addRound", side: "lower" })}>
                  <Plus className="h-3 w-3" /> Primeiro confronto inferior
                </ToolBtn>
                <ToolBtn label="Criar grande final" onClick={() => run({ type: "toggleGrandFinal" })}>
                  <Plus className="h-3 w-3" /> Grande final
                </ToolBtn>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {upperColumns.length > 0 ? (
              <BracketTreeSection
                label={isDoubleElim ? "Chave Superior" : undefined}
                accent="red"
                columns={upperColumns}
                teamById={teamById}
                selectedId={openMatchId}
                editing={editing}
                columnTools={columnTools}
                onSelectMatch={setOpenMatchId}
              />
            ) : null}

            {lowerColumns.length > 0 ? (
              <BracketTreeSection
                label="Chave Inferior"
                accent="red"
                columns={lowerColumns}
                teamById={teamById}
                selectedId={openMatchId}
                editing={editing}
                columnTools={columnTools}
                onSelectMatch={setOpenMatchId}
              />
            ) : null}

            {grandColumns.length > 0 ? (
              <BracketTreeSection
                label="Grande Final"
                accent="gold"
                columns={grandColumns}
                teamById={teamById}
                selectedId={openMatchId}
                editing={editing}
                columnTools={columnTools}
                onSelectMatch={setOpenMatchId}
              />
            ) : null}
          </div>
        )}
      </div>

      {openModal}
    </div>
  );
}
