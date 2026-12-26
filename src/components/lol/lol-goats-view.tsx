import { Award, Crown, Flame, Globe, Medal, ShieldCheck, Trophy, Users } from "lucide-react";
import type { CareerLedger, Championship, PlayerRole, Team } from "@/lib/lol/types";
import { computeLoLGoats } from "@/lib/lol/goats";
import { TeamLogo } from "./team-logo";
import { PlayerAvatar } from "./player-avatar";
import { CountryFlag } from "./country-flag";

const ROLE_LABEL: Record<PlayerRole, string> = {
  top: "TOP",
  jungle: "JG",
  mid: "MID",
  adc: "ADC",
  support: "SUP",
};

interface LolGoatsViewProps {
  career: CareerLedger;
  championships: Championship[];
  onSelectTeam: (team: Team) => void;
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#f5d56e] via-[#d4af37] to-[#b28922] font-display text-sm font-black text-[#0b0e14] shadow-[0_0_14px_rgba(212,175,55,0.35)]">
        #1
      </div>
    );
  }
  if (rank === 2) {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-slate-100 via-slate-300 to-slate-400 font-display text-sm font-black text-[#0b0e14] shadow-[0_0_10px_rgba(203,213,225,0.22)]">
        #2
      </div>
    );
  }
  if (rank === 3) {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#e49d67] via-[#c77943] to-[#945024] font-display text-sm font-black text-[#0b0e14] shadow-[0_0_10px_rgba(199,121,67,0.22)]">
        #3
      </div>
    );
  }
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center font-display text-sm font-bold tabular-nums text-slate-400">
      #{rank}
    </div>
  );
}

export function LolGoatsView({ career, championships, onSelectTeam }: LolGoatsViewProps) {
  const { teamGoats, playerGoats } = computeLoLGoats(career, championships);

  return (
    <div className="space-y-10">
      {/* Cabeçalho do Panteão */}
      <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-gradient-to-r from-[#1c1812] via-[#121620] to-[#111520] p-5 shadow-[0_14px_38px_-16px_rgba(0,0,0,0.85)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <Crown className="h-5 w-5 text-[#e5bf52]" />
              <h2 className="font-display text-xl font-extrabold uppercase tracking-[0.14em] text-[#e5bf52] sm:text-2xl">
                Panteão dos GOATs · Lendas Históricas do LoL
              </h2>
            </div>
            <p className="max-w-3xl text-xs leading-relaxed text-slate-400">
              Apenas a elite absoluta da história do League of Legends entra aqui. Ligas domésticas
              (CBLOL, LCK, LPL, LEC, LCS, LCP) <strong className="text-slate-200">não contam</strong> — apenas
              campanhas <strong className="text-[#e5bf52]">internacionais</strong> (Worlds, MSI e torneios globais)
              com <strong className="text-slate-200">dominância prolongada em 2+ temporadas distintas</strong>.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
            <span className="inline-flex items-center gap-1 rounded-md border border-[#d4af37]/40 bg-[#221c10] px-2.5 py-1 text-[#e5bf52]">
              <ShieldCheck className="h-3.5 w-3.5" /> Só Internacional
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-[#d4af37]/40 bg-[#221c10] px-2.5 py-1 text-[#e5bf52]">
              <Flame className="h-3.5 w-3.5" /> 2+ Anos no Topo
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#161b26] px-2.5 py-1 text-slate-300">
              Top 8 Times · Top 10 Players
            </span>
          </div>
        </div>
      </div>

      {/* SEÇÃO 1: TIMES GOAT */}
      <section>
        <div className="mb-4 flex items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/35 bg-[#221c10] text-[#e5bf52]">
            <Trophy className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-display text-xl font-extrabold uppercase tracking-[0.12em] text-[#e5bf52] sm:text-2xl">
              Times GOAT ({teamGoats.length}/8)
            </h3>
            <p className="text-xs text-slate-400">
              Dinastias que conquistaram múltiplos títulos internacionais ou dominaram Worlds/MSI por várias temporadas.
            </p>
          </div>
        </div>

        {teamGoats.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#d4af37]/30 bg-[#111520] p-8 text-center">
            <Crown className="mx-auto mb-2 h-8 w-8 text-[#e5bf52]/50" />
            <p className="font-display text-lg font-bold uppercase tracking-wider text-slate-100">
              Nenhuma dinastia atingiu o nível GOAT ainda
            </p>
            <p className="mx-auto mt-1 max-w-xl text-xs text-slate-400">
              Para evitar poluição, um time só entra aqui após dominar torneios internacionais
              em <strong className="text-slate-200">2 ou mais temporadas distintas</strong> (ex.: 2+ títulos de Worlds/MSI, ou 1 Major + múltiplos títulos/finais internacionais).
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {teamGoats.map((t) => {
              const isTop1 = t.rank === 1;
              return (
                <button
                  key={t.name}
                  type="button"
                  onClick={() =>
                    onSelectTeam({
                      id: `career:${t.name.toLowerCase()}`,
                      name: t.name,
                      tag: t.tag ?? "",
                      logo: t.logo,
                      region: t.region,
                    })
                  }
                  className={`group flex w-full items-center justify-between gap-4 rounded-xl border px-4 py-3.5 text-left transition-all ${
                    isTop1
                      ? "border-[#d4af37]/75 bg-gradient-to-r from-[#2c2312]/95 via-[#1c1914]/90 to-[#111520] shadow-[0_0_24px_rgba(212,175,55,0.16)] hover:border-[#f3d26a]"
                      : "border-white/[0.08] bg-[#111520] hover:border-[#d4af37]/40 hover:bg-[#151a27]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <RankBadge rank={t.rank} />
                    <TeamLogo
                      team={{
                        id: t.name,
                        name: t.name,
                        tag: t.tag ?? "",
                        logo: t.logo,
                        region: t.region,
                      }}
                      size={38}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-display text-base font-extrabold uppercase tracking-[0.06em] text-white transition-colors group-hover:text-[#e5bf52]">
                          {t.name}
                        </span>
                        {t.region ? (
                          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                            · {t.region}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                        Era {t.eraLabel}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
                        {t.worldsTitles > 0 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-200">
                            <Trophy className="h-3 w-3 text-[#e5bf52]" />
                            {t.worldsTitles}× Worlds
                          </span>
                        ) : null}
                        {t.msiTitles > 0 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-200">
                            <Award className="h-3 w-3 text-sky-400" />
                            {t.msiTitles}× MSI
                          </span>
                        ) : null}
                        {t.minorIntlTitles > 0 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-300">
                            <Globe className="h-3 w-3 text-indigo-400" />
                            {t.minorIntlTitles}× Int.
                          </span>
                        ) : null}
                        {t.majorFinals > 0 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-300">
                            <Medal className="h-3 w-3 text-amber-400" />
                            {t.majorFinals}× Final Major
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 pl-2 text-right">
                    <div className="font-mono text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500">
                      GOAT
                    </div>
                    <div className="mt-0.5 font-display text-2xl font-black tabular-nums leading-none text-[#e5bf52] sm:text-[26px]">
                      {t.goatScore}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* SEÇÃO 2: JOGADORES GOAT */}
      <section>
        <div className="mb-4 flex items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/35 bg-[#221c10] text-[#e5bf52]">
            <Users className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-display text-xl font-extrabold uppercase tracking-[0.12em] text-[#e5bf52] sm:text-2xl">
              Jogadores GOAT ({playerGoats.length}/10)
            </h3>
            <p className="text-xs text-slate-400">
              Ícones individuais com títulos, finais e MVPs internacionais sustentados ao longo de múltiplas temporadas.
            </p>
          </div>
        </div>

        {playerGoats.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#d4af37]/30 bg-[#111520] p-8 text-center">
            <Medal className="mx-auto mb-2 h-8 w-8 text-[#e5bf52]/50" />
            <p className="font-display text-lg font-bold uppercase tracking-wider text-slate-100">
              Nenhum jogador atingiu o panteão GOAT ainda
            </p>
            <p className="mx-auto mt-1 max-w-xl text-xs text-slate-400">
              Jogadores só entram aqui após acumular títulos, finais e MVPs em torneios
              internacionais ao longo de <strong className="text-slate-200">2 ou mais temporadas distintas</strong>. Ligas regionais nunca contam.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {playerGoats.map((p) => {
              const isTop1 = p.rank === 1;
              return (
                <div
                  key={p.ign}
                  className={`flex items-center justify-between gap-4 rounded-xl border px-4 py-3.5 transition-all ${
                    isTop1
                      ? "border-[#d4af37]/75 bg-gradient-to-r from-[#2c2312]/95 via-[#1c1914]/90 to-[#111520] shadow-[0_0_24px_rgba(212,175,55,0.16)]"
                      : "border-white/[0.08] bg-[#111520] hover:border-[#d4af37]/35"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <RankBadge rank={p.rank} />
                    <PlayerAvatar
                      ign={p.ign}
                      role={p.role}
                      country={p.country}
                      size="md"
                      highlight={isTop1}
                      className="shrink-0 rounded-lg"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-display text-base font-extrabold uppercase tracking-[0.06em] text-white">
                          {p.ign}
                        </span>
                        {p.country ? <CountryFlag code={p.country} size="sm" /> : null}
                        <span className="rounded border border-[#d4af37]/45 bg-[#251f11] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#e5bf52]">
                          {ROLE_LABEL[p.role]}
                        </span>
                        {p.retired ? (
                          <span className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
                            Aposentado
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                        {p.teamTag ? `${p.teamTag} · ` : ""}
                        {p.teamName} · Era {p.eraLabel}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
                        {p.worldsTitles > 0 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-200">
                            <Trophy className="h-3 w-3 text-[#e5bf52]" />
                            {p.worldsTitles}× Worlds
                          </span>
                        ) : null}
                        {p.msiTitles > 0 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-200">
                            <Award className="h-3 w-3 text-sky-400" />
                            {p.msiTitles}× MSI
                          </span>
                        ) : null}
                        {p.minorIntlTitles > 0 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-300">
                            <Globe className="h-3 w-3 text-indigo-400" />
                            {p.minorIntlTitles}× Int.
                          </span>
                        ) : null}
                        {p.intlMvps > 0 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-200">
                            <span className="inline-block h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.65)]" />
                            {p.intlMvps}× MVP Int.
                          </span>
                        ) : null}
                        {p.majorFinals > 0 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-300">
                            <Medal className="h-3 w-3 text-amber-400" />
                            {p.majorFinals}× Final Major
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 pl-2 text-right">
                    <div className="font-mono text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500">
                      GOAT
                    </div>
                    <div className="mt-0.5 font-display text-2xl font-black tabular-nums leading-none text-[#e5bf52] sm:text-[26px]">
                      {p.goatScore}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
