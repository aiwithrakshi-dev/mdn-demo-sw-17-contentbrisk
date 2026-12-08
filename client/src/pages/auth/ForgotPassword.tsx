import { LoadingButton } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errMsg } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Copy, MailCheck } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Link, useSearch } from "wouter";
import { AuthShell, EMAIL_RE, FormField } from "./AuthShell";

export default function ForgotPassword() {
  const search = new URLSearchParams(useSearch());
  const [email, setEmail] = React.useState(search.get("email") ?? "");
  const [touched, setTouched] = React.useState(false);
  const [result, setResult] = React.useState<{ resetUrl: string; expiresInMinutes: number } | null>(null);
  const forgot = trpc.auth.forgotPassword.useMutation();
  const err = !email ? "Email is required" : !EMAIL_RE.test(email) ? "Enter a valid email address" : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (err) return;
    try {
      const r = await forgot.mutateAsync({ email, origin: window.location.origin });
      setResult(r);
      toast.success("Reset link created");
    } catch (e2) {
      toast.error(errMsg(e2));
    }
  };

  if (result) {
    const path = new URL(result.resetUrl).pathname;
    return (
      <AuthShell title="Reset link ready" subtitle={<>A password reset link was generated for <span className="font-semibold text-foreground">{email}</span>.</>} footer={<Link href="/login" className="font-semibold text-tally hover:underline">Back to log in</Link>}>
        <div className="space-y-4">
          <div className="surface p-4">
            <div className="flex items-center gap-2 text-sm font-semibold"><MailCheck className="h-4 w-4 text-tally" /> Your reset email</div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Outgoing email isn't connected in this beta, so the link from the reset email is shown here. It works once and expires in {result.expiresInMinutes} minutes.
            </p>
            <div className="mt-3 flex gap-2">
              <Input readOnly value={result.resetUrl} className="h-9 text-xs" onFocus={e => e.target.select()} />
              <Button size="sm" variant="secondary" onClick={() => void navigator.clipboard.writeText(result.resetUrl).then(() => toast.success("Link copied"), () => toast.error("Couldn't copy — select and copy manually"))}>
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
          <Button asChild className="h-11 w-full"><Link href={path}>Open reset page</Link></Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Forgot your password?" subtitle="Enter your account email and we'll create a reset link." footer={<>Remembered it? <Link href="/login" className="font-semibold text-tally hover:underline">Log in</Link></>}>
      <form onSubmit={submit} className="space-y-5" noValidate>
        <FormField id="email" label="Email" error={touched ? err : null}>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value.trim())} onBlur={() => setTouched(true)} className={cn("h-11", touched && err && "border-red-500/60")} placeholder="you@studio.com" />
        </FormField>
        <LoadingButton type="submit" className="h-11 w-full" loading={forgot.isPending}>Send reset link</LoadingButton>
      </form>
    </AuthShell>
  );
}
