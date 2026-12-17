import { useState } from "react";
import { createPortal } from "react-dom";
import { BarChart3, Crown, Flame, Swords, X } from "lucide-react";
import type { PlayerBoxscore, SimulatedSeriesReport } from "@/lib/lol/match-engine";
import type { Team } from "@/lib/lol/types";
import { TeamLogo } from "./team-logo";

const ROLE_LABEL: Record<string, string> = {
  top: "TOP",
  jungle: "JNG",
  mid: "MID",
  adc: "ADC",
  support: "SUP",
};

function fmtGold(g: number): string {
  return `${(g / 1000).toFixed(1)}k`;
}

function TeamBoxTable({
  team,
  tag,
  compLabel,
  isBlue,
  won,
  kills,
  gold,
  towers,
  drakes,
  barons,
  players,
}: {
  team?: Team | null;
  tag: string;
  compLabel: string;
  isBlue: boolean;
  won: boolean;
  kills: number;
  gold: number;
  towers: number;
  drakes: number;
  barons: number;
  players: PlayerBoxscore[];
}) {
  return (
    <div
      className={`overflow-hidden rounded-lg border ${
        won ? "border-gold/60 bg-gold/5" : "border-border/60 bg-black/40"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 bg-black/50 px-3 py-2">
        <div className="flex items-center gap-2">
          <TeamLogo team={team ?? null} size={22} />
          <span className="font-display text-sm font-bold uppercase tracking-wider text-bone">
            {team?.name ?? tag}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
              isBlue ? "bg-sky-500/20 text-sky-300 border border-sky-400/40" : "bg-rose-500/20 text-rose-300 border border-rose-400/40"
            }`}
          >
            {isBlue ? "BLUE" : "RED"}
          </span>
          <span className="rounded border border-border/60 bg-card/60 px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">
            {compLabel}
          </span>
          {won ? (
            <span className="rounded bg-gold/25 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-gold">
              VITÓRIA
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-3 font-mono text-[10px] text-bone/90">
          <span>⚔️ {kills}</span>
          <span className="text-gold">💰 {fmtGold(gold)}</span>
          <span>🗼 {towers}</span>
          <span>🐉 {drakes}</span>
          <span>👾 {barons}</span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left font-mono text-[11px]">
          <thead>
            <tr className="border-b border-border/40 bg-black/30 text-[9px] uppercase tracking-wider text-muted-foreground">
              <th className="px-2.5 py-1.5">Rota</th>
              <th className="px-2 py-1.5">Jogador</th>
              <th className="px-2 py-1.5">Campeão</th>
              <th className="px-2 py-1.5 text-center">Nv</th>
              <th className="px-2 py-1.5 text-center">K / D / A</th>
              <th className="px-2 py-1.5 text-right">CS</th>
              <th className="px-2 py-1.5 text-right">Ouro</th>
              <th className="px-2 py-1.5 text-center">Itens</th>
              <th className="px-2.5 py-1.5 text-right">Nota</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr
                key={`${p.role}-${p.ign}`}
                className={`border-b border-border/25 last:border-b-0 ${
                  p.isMvp ? "bg-gold/15" : "hover:bg-white/5"
                }`}
              >
                <td className="px-2.5 py-1.5 text-[10px] font-bold text-muted-foreground">
                  {ROLE_LABEL[p.role] ?? p.role.toUpperCase()}
                </td>
                <td className="px-2 py-1.5 font-semibold text-bone whitespace-nowrap">
                  {p.ign}
                  {p.isMvp ? (
                    <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-gold px-1 py-0.2 text-[8px] font-black text-ink">
                      <Crown className="h-2.5 w-2.5" /> MVP
                    </span>
                  ) : null}
                </td>
                <td className="px-2 py-1.5 text-sky-200 whitespace-nowrap">{p.champion}</td>
                <td className="px-2 py-1.5 text-center text-muted-foreground">{p.level}</td>
                <td className="px-2 py-1.5 text-center font-bold text-bone whitespace-nowrap">
                  {p.kills}/{p.deaths}/{p.assists}
                </td>
                <td className="px-2 py-1.5 text-right text-muted-foreground">{p.cs}</td>
                <td className="px-2 py-1.5 text-right text-gold">{fmtGold(p.gold)}</td>
                <td className="px-2 py-1.5 text-center text-emerald-300">{p.items}</td>
                <td className="px-2.5 py-1.5 text-right font-bold">
                  <span
                    className={
                      p.rating >= 8.5
                        ? "text-gold"
                        : p.rating >= 7.0
                          ? "text-emerald-300"
                          : "text-muted-foreground"
                    }
                  >
                    {p.rating.toFixed(1)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function MatchBoxscoreModal({
  report,
  teamA,
  teamB,
  onClose,
}: {
  report: SimulatedSeriesReport;
  teamA?: Team | null;
  teamB?: Team | null;
  onClose: () => void;
}) {
  const [mapIdx, setMapIdx] = useState(0);
  const map = report.maps[Math.min(mapIdx, Math.max(0, report.maps.length - 1))];
  if (!map) return null;

  const goldLeadText =
    map.goldDiffA >= 0
      ? `${report.teamATag} +${fmtGold(map.goldDiffA)}`
      : `${report.teamBTag} +${fmtGold(-map.goldDiffA)}`;

  const modal = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden border-2 border-gold bg-background text-foreground shadow-[0_0_40px_rgba(0,0,0,0.9)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-gold/30 bg-gradient-to-r from-gold/15 via-black/80 to-gold/15 px-5 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <BarChart3 className="h-5 w-5 text-gold shrink-0" />
            <div className="min-w-0">
              <div className="font-display text-base font-black uppercase tracking-wider text-bone truncate">
                {report.teamAName} {report.a} × {report.b} {report.teamBName}
              </div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Relatório Real de Summoner&apos;s Rift • {report.maps.length} mapa(s) simulado(s) pelos 10 jogadores
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-border p-1.5 text-muted-foreground hover:border-gold hover:text-bone"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Map Selector Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 bg-black/60 px-5 py-2.5">
          {report.maps.map((m, idx) => {
            const wTag = m.winner === "a" ? report.teamATag : report.teamBTag;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setMapIdx(idx)}
                className={`flex items-center gap-1.5 rounded border px-3 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                  idx === mapIdx
                    ? "border-gold bg-gold/20 text-gold"
                    : "border-border/50 bg-card/40 text-muted-foreground hover:border-gold/50 hover:text-bone"
                }`}
              >
                <span>Mapa {idx + 1}</span>
                <span className="text-[10px] opacity-80">
                  ({wTag} · {m.durationMin}m)
                </span>
                {m.wasUpset ? <Flame className="h-3 w-3 text-amber-400" /> : null}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Resumo do Mapa */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-card/50 px-4 py-2.5 text-xs font-mono">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-gold">⏱️ {map.durationMin}:00</span>
              <span className="text-muted-foreground">•</span>
              <span>
                Placar: <strong className="text-bone">{map.killsA} × {map.killsB}</strong>
              </span>
              <span className="text-muted-foreground">•</span>
              <span>
                Ouro: <strong className="text-gold">{goldLeadText}</strong>
              </span>
              {map.soulWinner ? (
                <>
                  <span className="text-muted-foreground">•</span>
                  <span className="text-amber-300">
                    🐉 Alma {map.soulType} ({map.soulWinner === "a" ? report.teamATag : report.teamBTag})
                  </span>
                </>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {map.wasUpset ? (
                <span className="rounded bg-amber-500/20 border border-amber-400/50 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                  🦓 ZEBRA
                </span>
              ) : null}
              {map.wasComeback ? (
                <span className="rounded bg-emerald-500/20 border border-emerald-400/50 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  🔥 VIRADA
                </span>
              ) : null}
              {map.hadBaronSteal ? (
                <span className="rounded bg-purple-500/20 border border-purple-400/50 px-2 py-0.5 text-[10px] font-bold text-purple-300">
                  🤯 ROUBO DE BARÃO
                </span>
              ) : null}
              {map.hadElderFight ? (
                <span className="rounded bg-rose-500/20 border border-rose-400/50 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                  🐉 ANCIÃO
                </span>
              ) : null}
            </div>
          </div>

          {/* Boxscore 5v5 */}
          <div className="space-y-3">
            <TeamBoxTable
              team={teamA}
              tag={report.teamATag}
              compLabel={map.compLabelA}
              isBlue={map.blueSide === "a"}
              won={map.winner === "a"}
              kills={map.killsA}
              gold={map.goldA}
              towers={map.towersA}
              drakes={map.drakesA}
              barons={map.baronsA}
              players={map.playersA}
            />
            <TeamBoxTable
              team={teamB}
              tag={report.teamBTag}
              compLabel={map.compLabelB}
              isBlue={map.blueSide === "b"}
              won={map.winner === "b"}
              kills={map.killsB}
              gold={map.goldB}
              towers={map.towersB}
              drakes={map.drakesB}
              barons={map.baronsB}
              players={map.playersB}
            />
          </div>

          {/* Linha do Tempo Real da Partida */}
          <div className="rounded-lg border border-border/60 bg-black/50 p-3.5">
            <div className="mb-2.5 flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-widest text-gold">
              <Swords className="h-3.5 w-3.5" /> Linha do Tempo do Mapa {mapIdx + 1}
            </div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {map.events.map((ev, i) => (
                <div
                  key={`${ev.timeLabel}-${i}`}
                  className={`rounded border px-2.5 py-1.5 text-xs ${
                    ev.important
                      ? "border-gold/50 bg-gold/10 text-bone font-medium"
                      : "border-border/35 bg-card/30 text-muted-foreground"
                  }`}
                >
                  <span className="mr-2 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold">
                    {ev.timeLabel}
                  </span>
                  <span>{ev.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") return modal;
  return createPortal(modal, document.body);
}
