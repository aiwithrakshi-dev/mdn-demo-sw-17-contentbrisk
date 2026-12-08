import { FullPageLoader, LoadingButton } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { errMsg } from "@/lib/session";
import { clearToken } from "@/lib/token";
import { trpc } from "@/lib/trpc";
import { CheckCircle2, XCircle } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Link, useParams } from "wouter";
import { AuthShell, FormField, PasswordInput, passwordError } from "./AuthShell";

export default function ResetPassword() {
  const { token } = useParams<{ token: string }>();
  const check = trpc.auth.checkResetToken.useQuery({ token: token ?? "" }, { enabled: !!token && token.length >= 10, retry: false });
  const [pw, setPw] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const utils = trpc.useUtils();
  const reset = trpc.auth.resetPassword.useMutation();
  const pwErr = passwordError(pw);
  const cErr = !confirm ? "Confirm your password" : confirm !== pw ? "Passwords don't match" : null;

  if (!token || token.length < 10 || check.data?.valid === false || check.isError) {
    return (
      <AuthShell title="Link expired or invalid" subtitle="Reset links work once and expire after an hour." footer={<Link href="/login" className="font-semibold text-tally hover:underline">Back to log in</Link>}>
        <div className="flex items-center gap-2 text-sm text-red-300"><XCircle className="h-4 w-4" /> This reset link can't be used.</div>
        <Button asChild className="mt-6 h-11 w-full"><Link href="/forgot-password">Request a new link</Link></Button>
      </AuthShell>
    );
  }
  if (check.isLoading) return <FullPageLoader label="Checking your reset link…" />;

  if (done) {
    return (
      <AuthShell title="Password updated" subtitle="You can now log in with your new password.">
        <div className="flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Your password was reset successfully.</div>
        <Button asChild className="mt-6 h-11 w-full"><Link href={`/login${check.data?.email ? `?email=${encodeURIComponent(check.data.email)}` : ""}`}>Log in</Link></Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Set a new password" subtitle={check.data?.email ? <>For <span className="font-semibold text-foreground">{check.data.email}</span></> : undefined}>
      <form
        className="space-y-5"
        noValidate
        onSubmit={async e => {
          e.preventDefault();
          setTouched(true);
          if (pwErr || cErr) return;
          try {
            await reset.mutateAsync({ token, password: pw });
            clearToken();
            utils.auth.session.setData(undefined, null);
            setDone(true);
            toast.success("Password updated");
          } catch (err) {
            toast.error(errMsg(err));
          }
        }}
      >
        <FormField id="pw" label="New password" error={touched ? pwErr : null}>
          <PasswordInput id="pw" value={pw} onChange={setPw} invalid={touched && !!pwErr} autoComplete="new-password" />
        </FormField>
        <FormField id="confirm" label="Confirm new password" error={touched ? cErr : null}>
          <PasswordInput id="confirm" value={confirm} onChange={setConfirm} invalid={touched && !!cErr} autoComplete="new-password" />
        </FormField>
        <LoadingButton type="submit" className="h-11 w-full" loading={reset.isPending}>Update password</LoadingButton>
      </form>
    </AuthShell>
  );
}
