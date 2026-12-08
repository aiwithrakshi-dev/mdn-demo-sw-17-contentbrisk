import { LoadingButton } from "@/components/app/common";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { errMsg, useSession } from "@/lib/session";
import { setToken } from "@/lib/token";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import * as React from "react";
import { toast } from "sonner";
import { Link, useLocation, useSearch } from "wouter";
import { AuthShell, EMAIL_RE, FormField, PasswordInput, safeNext } from "./AuthShell";

export default function Login() {
  const search = new URLSearchParams(useSearch());
  const next = safeNext(search.get("next"));
  const [, navigate] = useLocation();
  const { user, loading } = useSession();
  const [email, setEmail] = React.useState(search.get("email") ?? "");
  const [password, setPassword] = React.useState("");
  const [remember, setRemember] = React.useState(true);
  const [touched, setTouched] = React.useState<{ email?: boolean; password?: boolean }>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const utils = trpc.useUtils();
  const login = trpc.auth.login.useMutation();

  React.useEffect(() => {
    const flash = sessionStorage.getItem("cb_flash");
    if (flash) {
      sessionStorage.removeItem("cb_flash");
      toast.success(flash);
    }
  }, []);

  React.useEffect(() => {
    if (!loading && user) navigate(next ?? "/dashboard");
  }, [loading, user, next, navigate]);

  const emailErr = !email ? "Email is required" : !EMAIL_RE.test(email) ? "Enter a valid email address" : null;
  const pwErr = !password ? "Password is required" : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ email: true, password: true });
    setFormError(null);
    if (emailErr || pwErr) return;
    try {
      const { token } = await login.mutateAsync({ email, password, remember });
      setToken(token, remember);
      await utils.auth.session.invalidate();
      toast.success("Welcome back!");
      navigate(next ?? "/dashboard");
    } catch (err) {
      const m = errMsg(err);
      setFormError(m);
      toast.error(m);
    }
  };

  return (
    <AuthShell title="Log in to ContentBrisk" subtitle="Pick up the week where you left it." footer={<>New here? <Link href={`/signup${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-tally hover:underline">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-5" noValidate>
        {formError && <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">{formError}</div>}
        <FormField id="email" label="Email" error={touched.email ? emailErr : null}>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value.trim())} onBlur={() => setTouched(t => ({ ...t, email: true }))} aria-invalid={(touched.email && !!emailErr) || undefined} className={cn("h-11", touched.email && emailErr && "border-red-500/60")} placeholder="you@studio.com" />
        </FormField>
        <FormField id="password" label="Password" error={touched.password ? pwErr : null} aside={<Link href={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ""}`} className="text-xs font-semibold text-tally hover:underline">Forgot password?</Link>}>
          <PasswordInput id="password" value={password} onChange={setPassword} onBlur={() => setTouched(t => ({ ...t, password: true }))} invalid={touched.password && !!pwErr} autoComplete="current-password" />
        </FormField>
        <label className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <Checkbox checked={remember} onCheckedChange={v => setRemember(v === true)} /> Remember me for 30 days
        </label>
        <LoadingButton type="submit" className="h-11 w-full text-[15px]" loading={login.isPending}>Log in</LoadingButton>
      </form>
    </AuthShell>
  );
}
