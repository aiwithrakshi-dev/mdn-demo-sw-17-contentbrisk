import { LoadingButton, PageHeader, UserAvatar } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errMsg, useSession } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import { uploadAsset } from "@/lib/upload";
import { ROLE_LABEL } from "@shared/stages";
import { Camera, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { PasswordInput, passwordError } from "./auth/AuthShell";

export default function Profile() {
  const { user, role, workspace } = useSession();
  const [name, setName] = React.useState(user?.name ?? "");
  const [avatar, setAvatar] = React.useState<string | null>(user?.avatarUrl ?? null);
  const [uploading, setUploading] = React.useState<number | null>(null);
  const [pw, setPw] = React.useState({ current: "", next: "", confirm: "" });
  const [pwTouched, setPwTouched] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const utils = trpc.useUtils();

  React.useEffect(() => {
    if (user) {
      setName(user.name);
      setAvatar(user.avatarUrl);
    }
  }, [user]);

  const update = trpc.auth.updateProfile.useMutation({
    onSuccess: () => { toast.success("Profile saved"); void utils.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });
  const change = trpc.auth.changePassword.useMutation({
    onSuccess: () => { toast.success("Password changed"); setPw({ current: "", next: "", confirm: "" }); setPwTouched(false); },
    onError: e => toast.error(errMsg(e)),
  });

  const nextErr = passwordError(pw.next);
  const confirmErr = pw.confirm !== pw.next ? "Passwords don't match" : null;

  if (!user) return null;
  const dirty = name.trim() !== user.name || avatar !== user.avatarUrl;

  return (
    <>
      <PageHeader title="Profile" description={`${user.email} · ${role ? ROLE_LABEL[role] : ""} at ${workspace?.name ?? ""}`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="surface space-y-5 p-5">
          <h2 className="font-bold">Your details</h2>
          <div className="flex items-center gap-4">
            <UserAvatar name={name} src={avatar} className="h-20 w-20 text-lg" />
            <div className="space-y-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async e => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setUploading(0);
                  try {
                    setAvatar(await uploadAsset(f, setUploading));
                    toast.success("Photo uploaded — save to apply");
                  } catch (err) {
                    toast.error(errMsg(err));
                  } finally {
                    setUploading(null);
                    if (fileRef.current) fileRef.current.value = "";
                  }
                }}
              />
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={uploading !== null} onClick={() => fileRef.current?.click()}>
                  <Camera className="h-3.5 w-3.5" /> {uploading !== null ? `Uploading ${uploading}%` : "Change photo"}
                </Button>
                {avatar && <Button variant="ghost" size="sm" onClick={() => setAvatar(null)}><X className="h-3.5 w-3.5" /> Remove</Button>}
              </div>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pname">Name</Label>
            <Input id="pname" value={name} onChange={e => setName(e.target.value)} />
            {name.trim().length < 2 && <p className="text-xs text-red-400">Name is required</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Email</Label>
            <Input value={user.email} disabled />
          </div>
          <LoadingButton loading={update.isPending} disabled={!dirty || name.trim().length < 2} onClick={() => update.mutate({ name: name.trim(), avatarUrl: avatar })}>Save profile</LoadingButton>
        </div>

        <form
          className="surface space-y-4 p-5"
          onSubmit={e => {
            e.preventDefault();
            setPwTouched(true);
            if (!pw.current || nextErr || confirmErr) return;
            change.mutate({ current: pw.current, next: pw.next });
          }}
        >
          <h2 className="font-bold">Change password</h2>
          <div className="space-y-1.5">
            <Label htmlFor="cur">Current password</Label>
            <PasswordInput id="cur" value={pw.current} onChange={v => setPw(p => ({ ...p, current: v }))} autoComplete="current-password" invalid={pwTouched && !pw.current} />
            {pwTouched && !pw.current && <p className="text-xs text-red-400">Current password is required</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new">New password</Label>
            <PasswordInput id="new" value={pw.next} onChange={v => setPw(p => ({ ...p, next: v }))} autoComplete="new-password" invalid={pwTouched && !!nextErr} />
            {pwTouched && nextErr && <p className="text-xs text-red-400">{nextErr}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="conf">Confirm new password</Label>
            <PasswordInput id="conf" value={pw.confirm} onChange={v => setPw(p => ({ ...p, confirm: v }))} autoComplete="new-password" invalid={pwTouched && !!confirmErr} />
            {pwTouched && confirmErr && <p className="text-xs text-red-400">{confirmErr}</p>}
          </div>
          <LoadingButton type="submit" loading={change.isPending}>Update password</LoadingButton>
        </form>
      </div>
    </>
  );
}
