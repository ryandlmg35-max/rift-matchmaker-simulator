import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Cloud, CloudOff, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { startSync, stopSync } from "@/lib/cloud/sync";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export function AccountButton() {
  const [email, setEmail] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"in" | "up">("in");
  const [form, setForm] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      setEmail(session?.user.email ?? null);
      if (session?.user && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
        setOpen(false);
        void startSync(session.user.id);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } =
      mode === "in"
        ? await supabase.auth.signInWithPassword(form)
        : await supabase.auth.signUp({ ...form, options: { emailRedirectTo: window.location.origin } });
    setBusy(false);
    if (error) return toast.error(error.message);
    if (mode === "up") toast.success("Conta criada! Confirme pelo link enviado ao seu e-mail.");
  }

  async function google() {
    const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
    if (r && "error" in r && r.error) toast.error(String(r.error));
  }

  async function logout() {
    await stopSync();
    await supabase.auth.signOut();
    toast("Você saiu. Os saves continuam guardados na nuvem.");
  }

  return (
    <>
      <div className="fixed bottom-4 left-4 z-50">
        {email ? (
          <div className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs shadow-lg">
            <Cloud className="h-4 w-4 text-primary" />
            <span className="max-w-40 truncate">Salvo na nuvem · {email}</span>
            <button onClick={logout} title="Sair" className="text-muted-foreground hover:text-foreground"><LogOut className="h-4 w-4" /></button>
          </div>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
            <CloudOff className="mr-1 h-4 w-4" /> Entrar para salvar na nuvem
          </Button>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{mode === "in" ? "Entrar" : "Criar conta"}</DialogTitle>
            <DialogDescription>Seus campeonatos e carreiras ficam salvos na nuvem e acessíveis de qualquer aparelho.</DialogDescription>
          </DialogHeader>
          <Button variant="outline" onClick={google}>Continuar com Google</Button>
          <form onSubmit={submit} className="space-y-3">
            <Input type="email" required placeholder="E-mail" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input type="password" required minLength={6} placeholder="Senha" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <Button type="submit" className="w-full" disabled={busy}>{mode === "in" ? "Entrar" : "Criar conta"}</Button>
          </form>
          <button className="text-sm text-muted-foreground underline" onClick={() => setMode(mode === "in" ? "up" : "in")}>
            {mode === "in" ? "Não tem conta? Criar conta" : "Já tem conta? Entrar"}
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
}
