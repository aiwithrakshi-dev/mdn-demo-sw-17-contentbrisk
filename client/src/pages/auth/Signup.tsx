import { LoadingButton } from "@/components/app/common";
import { Input } from "@/components/ui/input";
import { errMsg, useSession } from "@/lib/session";
import { setToken } from "@/lib/token";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Check, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Link, useLocation, useSearch } from "wouter";
import { AuthShell, EMAIL_RE, FormField, PasswordInput, passwordError, safeNext } from "./AuthShell";

export default function Signup() {
  const search = new URLSearchParams(useSearch());
  const next = safeNext(search.get("next"));
  const [, navigate] = useLocation();
  const { user, loading } = useSession();
  const [form, setForm] = React.useState({ name: "", email: search.get("email") ?? "", password: "", confirm: "" });
  const [touched, setTouched] = React.useState<Record<string, boolean>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const utils = trpc.useUtils();
  const signup = trpc.auth.signup.useMutation();

  React.useEffect(() => {
    if (!loading && user) navigate(next ?? "/dashboard");
  }, [loading, user, next, navigate]);

  const errors = {
    name: form.name.trim().length < 2 ? "Enter your full name" : null,
    email: !form.email ? "Email is required" : !EMAIL_RE.test(form.email) ? "Enter a valid email address" : null,
    password: passwordError(form.password),
    confirm: !form.confirm ? "Confirm your password" : form.confirm !== form.password ? "Passwords don't match" : null,
  };
  const set = (k: keyof typeof form) => (v: string) => setForm(f => ({ ...f, [k]: v }));
  const touch = (k: string) => () => setTouched(t => ({ ...t, [k]: true }));
  const show = (k: keyof typeof errors) => (touched[k] ? errors[k] : null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, email: true, password: true, confirm: true });
    setFormError(null);
    if (Object.values(errors).some(Boolean)) return;
    try {
      const { token } = await signup.mutateAsync({ name: form.name.trim(), email: form.email, password: form.password, remember: true });
      setToken(token, true);
      await utils.auth.session.invalidate();
      toast.success("Account created");
      navigate(next ?? "/onboarding");
    } catch (err) {
      const m = errMsg(err);
      setFormError(m);
      toast.error(m);
    }
  };

  const rules = [
    { ok: form.password.length >= 8, label: "8+ characters" },
    { ok: /[A-Za-z]/.test(form.password), label: "a letter" },
    { ok: /[0-9]/.test(form.password), label: "a number" },
  ];

  return (
    <AuthShell title="Create your studio account" subtitle="Two minutes to your first trend research." footer={<>Already have an account? <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-tally hover:underline">Log in</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {formError && <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">{formError}</div>}
        <FormField id="name" label="Full name" error={show("name")}>
          <Input id="name" autoComplete="name" value={form.name} onChange={e => set("name")(e.target.value)} onBlur={touch("name")} className={cn("h-11", show("name") && "border-red-500/60")} placeholder="Rakshith K" />
        </FormField>
        <FormField id="email" label="Email" error={show("email")}>
          <Input id="email" type="email" autoComplete="email" value={form.email} onChange={e => set("email")(e.target.value.trim())} onBlur={touch("email")} className={cn("h-11", show("email") && "border-red-500/60")} placeholder="you@studio.com" />
        </FormField>
        <FormField id="password" label="Password" error={show("password")}>
          <PasswordInput id="password" value={form.password} onChange={set("password")} onBlur={touch("password")} invalid={!!show("password")} autoComplete="new-password" />
          <div className="flex flex-wrap gap-3 pt-1">
            {rules.map(r => (
              <span key={r.label} className={cn("inline-flex items-center gap-1 text-[11.5px]", r.ok ? "text-emerald-400" : "text-muted-foreground")}>
                {r.ok ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />} {r.label}
              </span>
            ))}
          </div>
        </FormField>
        <FormField id="confirm" label="Confirm password" error={show("confirm")}>
          <PasswordInput id="confirm" value={form.confirm} onChange={set("confirm")} onBlur={touch("confirm")} invalid={!!show("confirm")} autoComplete="new-password" />
        </FormField>
        <LoadingButton type="submit" className="h-11 w-full text-[15px]" loading={signup.isPending}>Create account</LoadingButton>
      </form>
    </AuthShell>
  );
}
