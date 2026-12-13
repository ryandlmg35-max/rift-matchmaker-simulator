import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Crown, Globe, Search, ShieldCheck, Sparkles, UserCheck, X } from "lucide-react";
import type { Championship, Team } from "@/lib/lol/types";
import { useStore } from "@/lib/lol/store";
import { LOCAL_REGIONS } from "@/lib/lol/local-teams";
import { TeamLogo } from "./team-logo";

export function CblolConferencesModal({
  championship,
  onClose,
}: {
  championship: Championship;
  onClose: () => void;
}) {
  const {
    championships,
    convertCblolToConferences,
    togglePartnerTeam,
    replaceNonPartnerWithGlobalApplicant,
  } = useStore();

  const [tab, setTab] = useState<"partners" | "global">("partners");
  const [selectedOutId, setSelectedOutId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [customName, setCustomName] = useState("");
  const [customTag, setCustomTag] = useState("");

  const isConferences = !!championship.conferencesEnabled;
  const partnerSet = useMemo(
    () => new Set((championship.partnerTeamNames ?? []).map((n) => n.trim().toLowerCase())),
    [championship.partnerTeamNames],
  );

  // Descobre em qual conferência (Norte / Sul) cada time está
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

  // Catálogo global de clubes de todas as regiões do mundo (excluindo os que já estão no CBLOL)
  const existingNames = useMemo(
    () => new Set(championship.teams.map((t) => t.name.trim().toLowerCase())),
    [championship.teams],
  );

  const globalCandidates = useMemo(() => {
    const map = new Map<
      string,
      { name: string; tag: string; region: string; logo?: string; roster?: Team["roster"] }
    >();
    // 1) Times de outros campeonatos do save (com elencos vivos)
    for (const c of championships) {
      if (c.id === championship.id || (c.game ?? "lol") !== (championship.game ?? "lol")) continue;
      for (const t of [...c.teams, ...(c.serieB?.teams ?? [])]) {
        const k = t.name.trim().toLowerCase();
        if (existingNames.has(k) || map.has(k)) continue;
        map.set(k, {
          name: t.name,
          tag: t.tag,
          region: t.region || c.region || "Global",
          logo: t.logo,
          roster: t.roster,
        });
      }
    }
    // 2) Catálogo oficial de todas as regiões do mundo
    for (const reg of LOCAL_REGIONS) {
      for (const t of reg.teams) {
        const k = t.name.trim().toLowerCase();
        if (existingNames.has(k) || map.has(k)) continue;
        map.set(k, {
          name: t.name,
          tag: t.tag,
          region: reg.name,
          logo: t.logo,
        });
      }
    }
    const q = searchQuery.trim().toLowerCase();
    return Array.from(map.values())
      .filter(
        (t) =>
          !q ||
          t.name.toLowerCase().includes(q) ||
          t.tag.toLowerCase().includes(q) ||
          t.region.toLowerCase().includes(q),
      )
      .sort((a, b) => a.region.localeCompare(b.region) || a.name.localeCompare(b.name));
  }, [championships, championship.id, championship.game, existingNames, searchQuery]);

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
              Sem rebaixamento · Conferência Norte × Conferência Sul · Liga Brasileira aberta a qualquer clube do mundo (mín. 3 BR).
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
                Encerra a Série B e o rebaixamento, unificando todos os clubes em <strong>2 Conferências (Norte e Sul)</strong>.
                Você escolhe quais clubes serão <strong>Equipes Parceiras</strong> (recebem 200M/mês e têm vaga protegida).
                As demais ficam em <strong>Vagas Abertas</strong> e podem perder a vaga para qualquer time do mundo que se inscrever (naturalizado brasileiro com mínimo de 3 titulares BR).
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
                  Inscrição Global ({openTeams.length} vagas abertas)
                </button>
              </div>

              {tab === "partners" ? (
                <div className="space-y-3">
                  <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-muted-foreground">
                    Clique em qualquer clube para alternar entre{" "}
                    <strong className="text-gold">Equipe Parceira (200M/mês · vaga protegida)</strong> e{" "}
                    <strong className="text-emerald-300">Vaga Aberta (pode perder a vaga para qualquer clube do mundo)</strong>.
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
                  <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>
                      <strong>Regra Oficial do CBLOL Aberto:</strong> qualquer time do mundo pode assumir uma{" "}
                      <strong>Vaga Aberta</strong> (não-parceira). Ao entrar, o clube torna-se oficialmente brasileiro e
                      é regularizado automaticamente com <strong>mínimo de 3 titulares brasileiros</strong> (máx. 2 imports).
                    </span>
                  </div>

                  {openTeams.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-black/30 p-6 text-center text-xs text-muted-foreground">
                      Todos os times estão marcados como Parceiros. Desmarque ao menos 1 clube na aba{" "}
                      <strong>Equipes Parceiras</strong> para abrir uma vaga global.
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          1. Escolha qual Equipe Aberta perde a vaga:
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

                      {/* Inscrição customizada */}
                      <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                        <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-gold">
                          Inscrever organização personalizada do mundo:
                        </span>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={customName}
                            onChange={(e) => setCustomName(e.target.value)}
                            placeholder="Nome do time (ex: Karmine Corp BR)"
                            className="min-w-44 flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-xs text-white"
                          />
                          <input
                            type="text"
                            value={customTag}
                            onChange={(e) => setCustomTag(e.target.value.toUpperCase().slice(0, 5))}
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
                                replaceNonPartnerWithGlobalApplicant(championship.id, effectiveOutId, {
                                  name: customName.trim(),
                                  tag,
                                })
                              ) {
                                setCustomName("");
                                setCustomTag("");
                              }
                            }}
                            className="rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-3.5 py-1.5 font-mono text-xs font-bold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-40"
                          >
                            Inscrever no CBLOL
                          </button>
                        </div>
                      </div>

                      {/* Busca no catálogo global */}
                      <div className="space-y-2">
                        <div className="relative">
                          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Buscar qualquer time do mundo (LCK, LPL, LEC, LCS, LCP, LATAM...)"
                            className="w-full rounded-lg border border-white/15 bg-black/40 py-2 pr-3 pl-9 text-xs text-white"
                          />
                        </div>
                        <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                          {globalCandidates.slice(0, 40).map((cand) => (
                            <div
                              key={`${cand.region}-${cand.name}`}
                              className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <TeamLogo
                                  team={{
                                    id: cand.name,
                                    name: cand.name,
                                    tag: cand.tag,
                                    logo: cand.logo,
                                  }}
                                  size={22}
                                />
                                <div className="min-w-0">
                                  <span className="block truncate text-xs font-bold text-white">
                                    {cand.name}
                                  </span>
                                  <span className="font-mono text-[10px] text-muted-foreground">
                                    {cand.tag} · Origem: {cand.region} → 🇧🇷 CBLOL
                                  </span>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={!effectiveOutId}
                                onClick={() =>
                                  replaceNonPartnerWithGlobalApplicant(
                                    championship.id,
                                    effectiveOutId,
                                    cand,
                                  )
                                }
                                className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-40"
                              >
                                <UserCheck className="h-3 w-3" /> Assumir vaga
                              </button>
                            </div>
                          ))}
                        </div>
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
