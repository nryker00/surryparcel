import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { signInWithKey, signUpWithKey } from "@/lib/auth.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Surry County Tax Office" },
      { name: "description", content: "Sign in to your private Surry County parcel notes and photos." },
      { property: "og:title", content: "Sign in — Surry County Tax Office" },
      { property: "og:description", content: "Sign in to your private Surry County parcel notes and photos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [securityKey, setSecurityKey] = useState("");
  const [busy, setBusy] = useState(false);
  const doSignIn = useServerFn(signInWithKey);
  const doSignUp = useServerFn(signUpWithKey);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/map" });
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      if (s) navigate({ to: "/map" });
    });
    return () => data.subscription.unsubscribe();
  }, [navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const tokens =
        mode === "in"
          ? await doSignIn({ data: { username, password } })
          : await doSignUp({ data: { username, password, securityKey } });
      const { error } = await supabase.auth.setSession(tokens);
      if (error) throw error;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg.startsWith("[") ? "Please check your entries." : msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="topo-bg grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-sm rounded-xl border bg-card p-7 shadow-panel">
        <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-primary">Surry County Tax Office</p>
        <h1 className="mt-2 font-display text-2xl font-extrabold">{mode === "in" ? "Welcome back" : "Create your account"}</h1>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="username">Username</Label>
            <Input id="username" required minLength={3} autoCapitalize="none" autoCorrect="off" autoComplete="username" placeholder="e.g. jsmith" value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" required minLength={6} autoComplete={mode === "in" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {mode === "up" && (
            <div className="space-y-1.5">
              <Label htmlFor="key">Security key</Label>
              <Input id="key" type="password" required autoComplete="off" value={securityKey} onChange={(e) => setSecurityKey(e.target.value)} />
            </div>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Please wait…" : mode === "in" ? "Sign in" : "Sign up"}
          </Button>
        </form>
        <button
          className="mt-4 w-full text-center text-sm text-muted-foreground hover:text-foreground"
          onClick={() => setMode(mode === "in" ? "up" : "in")}
        >
          {mode === "in" ? "No account? Sign up" : "Have an account? Sign in"}
        </button>
      </div>
    </main>
  );
}
