import { useEffect, useState } from "react";
import { Sparkles, X, CheckCircle2, AlertCircle, KeyRound } from "lucide-react";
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

export function AiSettingsButton() {
  const [open, setOpen] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState<GeminiModelId>(GEMINI_MODEL);
  const [enabled, setEnabled] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);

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
            className="w-full max-w-md rounded-2xl border border-gold/40 bg-[#0d0e12] p-5 shadow-2xl text-foreground space-y-4"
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
