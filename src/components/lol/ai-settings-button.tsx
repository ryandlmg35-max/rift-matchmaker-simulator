import { useEffect, useMemo, useRef, useState } from "react";
import { Sparkles, X, CheckCircle2, AlertCircle, KeyRound, Camera, Square } from "lucide-react";
import {
  GEMINI_MODEL,
  getGeminiApiKey,
  getGeminiModel,
  isGeminiEnabled,
  setGeminiApiKey,
  setGeminiEnabled,
  setGeminiModel,
  testGeminiConnection,
  type GeminiModelId,
} from "@/lib/lol/ai-brain";
import { useStore } from "@/lib/lol/store";
import { ensureRoster } from "@/lib/lol/players";
import { getPlayerPhoto } from "@/lib/lol/player-photos";
import {
  generateUniquePlayerPhotoWithAI,
  getAiPhotoCount,
  hydrateAiPlayerPhotos,
  subscribeAiPhotos,
} from "@/lib/lol/ai-player-photos";
import type { Player } from "@/lib/lol/types";

export function AiSettingsButton() {
  const { championships } = useStore();
  const [open, setOpen] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState<GeminiModelId>(GEMINI_MODEL);
  const [enabled, setEnabled] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  // --- Gerador de Fotos Únicas IA (Gemini) ---
  const [photoTick, setPhotoTick] = useState(0);
  const [generatingPhotos, setGeneratingPhotos] = useState(false);
  const [photoProgress, setPhotoProgress] = useState<{
    done: number;
    total: number;
    currentIgn: string;
    lastPreview?: string;
    error?: string;
  } | null>(null);
  const stopPhotosRef = useRef(false);

  useEffect(() => {
    void hydrateAiPlayerPhotos();
    return subscribeAiPhotos(() => setPhotoTick((t) => t + 1));
  }, []);

  const missingPhotoPlayers = useMemo(() => {
    const map = new Map<string, { player: Player; teamName: string }>();
    for (const c of championships) {
      const allTeams = [...c.teams, ...(c.serieB?.teams ?? [])];
      for (const t of allTeams) {
        const roster = ensureRoster(t) ?? [];
        for (const p of roster) {
          const key = p.ign.trim().toLowerCase();
          if (!key || map.has(key)) continue;
          if (!getPlayerPhoto(p.ign)) {
            map.set(key, { player: p, teamName: t.name });
          }
        }
      }
    }
    return Array.from(map.values());
  }, [championships, photoTick]);

  const savedAiCount = useMemo(() => getAiPhotoCount(), [photoTick]);

  const handleGenerateMissingPhotos = async () => {
    if (!getGeminiApiKey()) {
      setStatus({ ok: false, msg: "Salve sua chave da API Gemini primeiro." });
      return;
    }
    const queue = [...missingPhotoPlayers];
    if (queue.length === 0) {
      setStatus({ ok: true, msg: "Todos os jogadores do seu save já têm foto!" });
      return;
    }
    stopPhotosRef.current = false;
    setGeneratingPhotos(true);
    setPhotoProgress({ done: 0, total: queue.length, currentIgn: queue[0].player.ign });

    let done = 0;
    for (const entry of queue) {
      if (stopPhotosRef.current) break;
      setPhotoProgress((prev) => ({
        done,
        total: queue.length,
        currentIgn: entry.player.ign,
        lastPreview: prev?.lastPreview,
      }));
      try {
        const dataUrl = await generateUniquePlayerPhotoWithAI(entry.player, entry.teamName);
        done++;
        setPhotoProgress({
          done,
          total: queue.length,
          currentIgn: entry.player.ign,
          lastPreview: dataUrl,
        });
        // Pequena pausa para evitar estourar rate limit da API
        await new Promise((r) => window.setTimeout(r, 500));
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Erro ao gerar foto.";
        setPhotoProgress((prev) => ({
          done,
          total: queue.length,
          currentIgn: entry.player.ign,
          lastPreview: prev?.lastPreview,
          error: msg,
        }));
        break;
      }
    }
    setGeneratingPhotos(false);
  };

  useEffect(() => {
    setApiKey(getGeminiApiKey());
    setModel(getGeminiModel());
    setEnabled(isGeminiEnabled());
  }, [open]);

  const handleSaveAndTest = async () => {
    const clean = apiKey.trim();
    if (!clean) {
      setGeminiApiKey("");
      setEnabled(false);
      setStatus({ ok: false, msg: "Chave removida. Modo IA desativado." });
      return;
    }
    setTesting(true);
    setStatus(null);
    const res = await testGeminiConnection(clean, model);
    setTesting(false);
    if (res.ok) {
      setGeminiApiKey(clean);
      setGeminiModel(model);
      setGeminiEnabled(true);
      setEnabled(true);
      setStatus({ ok: true, msg: `Conectado! Modelo ativo: ${res.model ?? model}` });
    } else {
      setStatus({ ok: false, msg: res.error ?? "Falha ao validar a chave." });
    }
  };

  const handleToggle = () => {
    const next = !enabled;
    setGeminiEnabled(next);
    setEnabled(next);
  };

  return (
    <>
      <div className="fixed bottom-4 right-4 z-50">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-mono font-semibold shadow-md backdrop-blur-md transition-all ${
            enabled
              ? "border-gold/60 bg-black/85 text-gold hover:bg-gold/15"
              : "border-border/70 bg-black/80 text-muted-foreground hover:border-gold/40 hover:text-foreground"
          }`}
          title="Configurar IA Google Gemini para negociações e coletivas"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {enabled ? "IA Gemini · Ativa" : "Configurar IA"}
        </button>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-gold/40 bg-[#0d0e12] p-5 shadow-2xl text-foreground space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-gold" />
                <h3 className="font-display text-base font-bold uppercase tracking-wider text-gold">
                  Cérebro IA · Google Gemini
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-white/10 hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Ative a IA para que <strong>jogadores pensem de verdade</strong> antes de aceitar contratos
              (pesando região Major vs Minor, Hall da Fama, idade e dinheiro) e para gerar{" "}
              <strong>coletivas de imprensa dinâmicas</strong>.
            </p>

            <div className="space-y-1.5">
              <label className="text-xs font-mono font-bold uppercase text-muted-foreground block">
                Modelo Gemini
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setModel("gemini-3-flash-preview");
                    setGeminiModel("gemini-3-flash-preview");
                  }}
                  className={`rounded-xl border p-2.5 text-left text-xs font-mono transition-all ${
                    model === "gemini-3-flash-preview"
                      ? "border-gold bg-gold/20 text-gold font-bold"
                      : "border-border/50 bg-black/30 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <div>🧠 Gemini 3 Flash</div>
                  <div className="text-[10px] font-normal opacity-80">Mais inteligente (padrão)</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModel("gemini-flash-lite-latest");
                    setGeminiModel("gemini-flash-lite-latest");
                  }}
                  className={`rounded-xl border p-2.5 text-left text-xs font-mono transition-all ${
                    model === "gemini-flash-lite-latest"
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-300 font-bold"
                      : "border-border/50 bg-black/30 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <div>⚡ Flash-Lite</div>
                  <div className="text-[10px] font-normal opacity-80">Mais econômico</div>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-mono font-bold uppercase text-muted-foreground flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-gold" />
                Chave API Google AI
              </label>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Cole sua chave do Google AI..."
                className="w-full rounded-lg border border-border/70 bg-black/50 px-3 py-2 text-xs font-mono text-foreground focus:border-gold focus:outline-none"
              />
            </div>

            {status && (
              <div
                className={`rounded-lg border p-2.5 text-xs font-mono flex items-start gap-2 ${
                  status.ok
                    ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-300"
                    : "border-blood/50 bg-blood/10 text-red-300"
                }`}
              >
                {status.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                )}
                <span>{status.msg}</span>
              </div>
            )}

            {/* Seção: Gerador de Fotos Únicas IA (Gemini) para jogadores sem foto */}
            <div className="rounded-xl border border-gold/30 bg-black/40 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-mono font-bold uppercase text-gold">
                  <Camera className="h-3.5 w-3.5" />
                  Fotos IA (Sem Foto)
                </div>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {missingPhotoPlayers.length} sem foto · {savedAiCount} IA salvas
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Gera um rosto único de adolescente pro-player (&quot;lolzeiro&quot;) para cada jogador sem foto — salvo permanentemente só naquele jogador, sem repetir fotos.
              </p>

              {photoProgress && (
                <div className="space-y-2 rounded-lg border border-border/50 bg-black/50 p-2.5">
                  <div className="flex items-center gap-2.5">
                    {photoProgress.lastPreview ? (
                      <img
                        src={photoProgress.lastPreview}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-lg border border-gold/50 object-cover"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1 text-[11px] font-mono">
                      <div className="truncate text-bone">
                        {generatingPhotos
                          ? `Gerando foto única: ${photoProgress.currentIgn}...`
                          : photoProgress.error
                            ? `Interrompido em ${photoProgress.currentIgn}`
                            : `Concluído! ${photoProgress.done} foto(s) criada(s).`}
                      </div>
                      <div className="text-[10px] text-gold">
                        Progresso: {photoProgress.done} / {photoProgress.total}
                      </div>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/70">
                    <div
                      className="h-full bg-gold transition-all duration-300"
                      style={{
                        width: `${Math.round((photoProgress.done / Math.max(1, photoProgress.total)) * 100)}%`,
                      }}
                    />
                  </div>
                  {photoProgress.error && (
                    <div className="text-[10px] font-mono text-red-300">
                      ⚠️ {photoProgress.error}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2">
                {generatingPhotos ? (
                  <button
                    type="button"
                    onClick={() => {
                      stopPhotosRef.current = true;
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-blood/60 bg-blood/20 px-3 py-2 text-xs font-mono font-bold text-red-200 hover:bg-blood/35"
                  >
                    <Square className="h-3.5 w-3.5" /> Parar Geração (o que já gerou fica salvo)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={missingPhotoPlayers.length === 0 || !getGeminiApiKey()}
                    onClick={handleGenerateMissingPhotos}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-gold/50 bg-gold/15 px-3 py-2 text-xs font-mono font-bold text-gold hover:bg-gold/25 disabled:opacity-40"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {missingPhotoPlayers.length === 0
                      ? "Todos os jogadores já têm foto!"
                      : `Gerar Fotos dos ${missingPhotoPlayers.length} Jogadores Sem Foto`}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/50">
              {getGeminiApiKey() ? (
                <button
                  type="button"
                  onClick={handleToggle}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-mono font-bold ${
                    enabled
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "border-border/60 bg-black/30 text-muted-foreground"
                  }`}
                >
                  {enabled ? "IA Ligada" : "IA Pausada"}
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-border/60 px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  disabled={testing}
                  onClick={handleSaveAndTest}
                  className="rounded-lg border border-gold bg-gold/20 px-4 py-1.5 text-xs font-bold text-gold hover:bg-gold/30 disabled:opacity-50"
                >
                  {testing ? "Testando..." : "Salvar e Testar"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
