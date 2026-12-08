import { FullPageLoader, LoadingButton } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { errMsg, useSession } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import { ROLE_LABEL } from "@shared/stages";
import { CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Link, useLocation, useParams } from "wouter";
import { AuthShell } from "./AuthShell";

export default function InviteAccept() {
  const { token } = useParams<{ token: string }>();
  const [, navigate] = useLocation();
  const { user, logout, loading } = useSession();
  const q = trpc.team.getInvite.useQuery({ token: token ?? "" }, { enabled: !!token && token.length >= 10, retry: false });
  const utils = trpc.useUtils();
  const accept = trpc.team.acceptInvite.useMutation({
    onSuccess: async () => {
      localStorage.removeItem("cb_brand");
      await utils.invalidate();
      toast.success("Welcome to the studio!");
      navigate("/dashboard");
    },
    onError: e => toast.error(errMsg(e)),
  });

  if (q.isLoading || loading) return <FullPageLoader label="Loading invite…" />;
  const inv = q.data;
  if (!inv) {
    return (
      <AuthShell title="Invite not found" subtitle="This invite link is invalid or was revoked." footer={<Link href="/" className="font-semibold text-tally hover:underline">Go to homepage</Link>}>
        <div className="flex items-center gap-2 text-sm text-red-300"><XCircle className="h-4 w-4" /> Ask the studio admin for a new invite.</div>
      </AuthShell>
    );
  }
  const next = `/invite/${token}`;
  const emailMatches = user && user.email.toLowerCase() === inv.email.toLowerCase();

  return (
    <AuthShell title={`Join ${inv.workspaceName}`} subtitle={<>{inv.inviterName || "An admin"} invited <span className="font-semibold text-foreground">{inv.email}</span> as <span className="font-semibold text-tally">{ROLE_LABEL[inv.role]}</span>.</>}>
      <div className="surface space-y-3 p-4 text-sm">
        <div className="flex justify-between"><span className="text-muted-foreground">Role</span><span className="font-semibold">{ROLE_LABEL[inv.role]}</span></div>
        <div className="flex justify-between gap-4"><span className="text-muted-foreground">Brands</span><span className="text-right font-semibold">{inv.role === "admin" ? "All brands" : inv.brands.map(b => b.name).join(", ") || "—"}</span></div>
        <div className="flex justify-between"><span className="text-muted-foreground">Status</span><span className="font-semibold capitalize">{inv.status}</span></div>
      </div>

      <div className="mt-6 space-y-3">
        {inv.status === "expired" ? (
          <div className="flex items-center gap-2 text-sm text-red-300"><XCircle className="h-4 w-4" /> This invite has expired. Ask the admin to resend it.</div>
        ) : inv.status === "accepted" && !emailMatches ? (
          <div className="flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 className="h-4 w-4" /> This invite was already accepted. <Link href="/login" className="font-semibold text-tally hover:underline">Log in</Link></div>
        ) : user ? (
          emailMatches ? (
            <LoadingButton className="h-11 w-full" loading={accept.isPending} onClick={() => accept.mutate({ token: token! })}>
              {inv.status === "accepted" ? "Open the studio" : "Accept invite"}
            </LoadingButton>
          ) : (
            <>
              <p className="text-sm text-amber-200">You're logged in as {user.email}. This invite is for {inv.email}.</p>
              <LoadingButton variant="secondary" className="h-11 w-full" onClick={() => void logout(`/login?email=${encodeURIComponent(inv.email)}&next=${encodeURIComponent(next)}`, "Logged out — sign in as the invited account")}>
                Log out and continue as {inv.email}
              </LoadingButton>
            </>
          )
        ) : inv.accountExists ? (
          <Button asChild className="h-11 w-full"><Link href={`/login?email=${encodeURIComponent(inv.email)}&next=${encodeURIComponent(next)}`}>Log in to accept</Link></Button>
        ) : (
          <>
            <Button asChild className="h-11 w-full"><Link href={`/signup?email=${encodeURIComponent(inv.email)}&next=${encodeURIComponent(next)}`}>Create account to accept</Link></Button>
            <Button asChild variant="ghost" className="w-full"><Link href={`/login?email=${encodeURIComponent(inv.email)}&next=${encodeURIComponent(next)}`}>I already have an account</Link></Button>
          </>
        )}
      </div>
    </AuthShell>
  );
}
