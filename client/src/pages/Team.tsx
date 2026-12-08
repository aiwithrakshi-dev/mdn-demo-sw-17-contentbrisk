import { ConfirmDialog, EmptyState, LoadingButton, PageHeader, StatusBadge, UserAvatar } from "@/components/app/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBrand } from "@/contexts/BrandContext";
import { useReelSheet } from "@/contexts/ReelSheetContext";
import { errMsg, timeAgo } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ROLE_LABEL, type StageRole } from "@shared/stages";
import { Briefcase, Copy, Mail, MailPlus, Pencil, Plus, RefreshCw, Trash2, UserMinus, Users } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useLocation, useSearch } from "wouter";

const ROLES: StageRole[] = ["admin", "producer", "editor", "client"];
const ROLE_HELP: Record<StageRole, string> = {
  admin: "Everything, all brands",
  producer: "Trending, Pipeline stages 1–3 and 7, Library",
  editor: "Pipeline stages 4–6, Library",
  client: "Assigned brands only — Approvals at stage 6, read-only elsewhere",
};

const inviteUrl = (token: string) => `${window.location.origin}/invite/${token}`;
const copy = (text: string, msg = "Link copied") => navigator.clipboard.writeText(text).then(() => toast.success(msg), () => toast.error("Couldn't copy — select and copy manually"));

function BrandChecklist({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const { brands } = useBrand();
  return (
    <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-white/10 p-1.5">
      {brands.map(b => (
        <label key={b.id} className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-white/[0.04]">
          <Checkbox checked={value.includes(b.id)} onCheckedChange={v => onChange(v === true ? [...value, b.id] : value.filter(x => x !== b.id))} />
          {b.name}
        </label>
      ))}
    </div>
  );
}

function InviteDialog({ open, onOpenChange, preset }: { open: boolean; onOpenChange: (o: boolean) => void; preset?: { role?: StageRole; email?: string; clientId?: number; brandIds?: number[] } }) {
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<StageRole>("producer");
  const [brandIds, setBrandIds] = React.useState<number[]>([]);
  const [clientId, setClientId] = React.useState<string>("none");
  const [link, setLink] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const clients = trpc.team.clients.useQuery(undefined, { enabled: open });
  const utils = trpc.useUtils();
  React.useEffect(() => {
    if (!open) return;
    setEmail(preset?.email ?? "");
    setRole(preset?.role ?? "producer");
    setBrandIds(preset?.brandIds ?? []);
    setClientId(preset?.clientId ? String(preset.clientId) : "none");
    setLink(null);
    setErr(null);
  }, [open, preset]);
  const create = trpc.team.createInvite.useMutation({
    onSuccess: r => {
      setLink(inviteUrl(r.token));
      toast.success("Invite created — share the link");
      void utils.team.invalidate();
    },
    onError: e => toast.error(errMsg(e)),
  });
  const submit = () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setErr("Enter a valid email address");
    if (role !== "admin" && brandIds.length === 0) return setErr("Pick at least one brand");
    setErr(null);
    create.mutate({ email, role, brandIds, clientId: role === "client" && clientId !== "none" ? Number(clientId) : null });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{link ? "Invite link ready" : "Invite a member"}</DialogTitle>
          <DialogDescription>{link ? `Send this link to ${email}. It expires in 7 days.` : "They'll get the role and brands you choose when they accept."}</DialogDescription>
        </DialogHeader>
        {link ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input readOnly value={link} onFocus={e => e.target.select()} className="text-xs" />
              <Button variant="secondary" onClick={() => void copy(link)}><Copy className="h-4 w-4" /> Copy</Button>
            </div>
            <Button asChild variant="ghost" className="w-full">
              <a href={`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("You're invited to ContentBrisk")}&body=${encodeURIComponent(`Join our studio on ContentBrisk: ${link}`)}`}><Mail className="h-4 w-4" /> Open in your email app</a>
            </Button>
            <DialogFooter><Button onClick={() => onOpenChange(false)}>Done</Button></DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="inv-email">Email</Label>
              <Input id="inv-email" type="email" value={email} onChange={e => setEmail(e.target.value.trim())} placeholder="teammate@studio.com" />
            </div>
            <div className="space-y-1.5">
              <Label>Role</Label>
              <Select value={role} onValueChange={v => setRole(v as StageRole)}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{ROLES.map(r => <SelectItem key={r} value={r}>{ROLE_LABEL[r]}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{ROLE_HELP[role]}</p>
            </div>
            {role !== "admin" && (
              <div className="space-y-1.5">
                <Label>Brands</Label>
                <BrandChecklist value={brandIds} onChange={setBrandIds} />
              </div>
            )}
            {role === "client" && (
              <div className="space-y-1.5">
                <Label>Client company (optional)</Label>
                <Select value={clientId} onValueChange={v => { setClientId(v); const c = clients.data?.find(x => String(x.id) === v); if (c) setBrandIds(c.brandIds); }}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not linked</SelectItem>
                    {clients.data?.map(c => <SelectItem key={c.id} value={String(c.id)}>{c.company}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            {err && <p className="text-xs text-red-400">{err}</p>}
            <DialogFooter>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
              <LoadingButton loading={create.isPending} onClick={submit}><MailPlus className="h-4 w-4" /> Create invite</LoadingButton>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function MemberDialog({ member, onClose }: { member: { id: number; name: string; role: StageRole; brandIds: number[] | null } | null; onClose: () => void }) {
  const [role, setRole] = React.useState<StageRole>("producer");
  const [brandIds, setBrandIds] = React.useState<number[]>([]);
  const utils = trpc.useUtils();
  React.useEffect(() => {
    if (member) {
      setRole(member.role);
      setBrandIds(member.brandIds ?? []);
    }
  }, [member]);
  const save = trpc.team.updateMember.useMutation({
    onSuccess: () => { toast.success("Member updated"); onClose(); void utils.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });
  return (
    <Dialog open={!!member} onOpenChange={o => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit {member?.name}</DialogTitle>
          <DialogDescription>Change the role and which brands they can access.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Role</Label>
            <Select value={role} onValueChange={v => setRole(v as StageRole)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{ROLES.map(r => <SelectItem key={r} value={r}>{ROLE_LABEL[r]}</SelectItem>)}</SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{ROLE_HELP[role]}</p>
          </div>
          {role !== "admin" && (
            <div className="space-y-1.5">
              <Label>Brands</Label>
              <BrandChecklist value={brandIds} onChange={setBrandIds} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <LoadingButton loading={save.isPending} onClick={() => member && save.mutate({ memberId: member.id, role, brandIds: role === "admin" ? null : brandIds })}>Save</LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type ClientRow = { id: number; company: string; contactName: string; contactEmail: string; brandIds: number[] };

function ClientDialog({ open, client, onClose }: { open: boolean; client: ClientRow | null; onClose: () => void }) {
  const [form, setForm] = React.useState({ company: "", contactName: "", contactEmail: "", brandIds: [] as number[] });
  const [err, setErr] = React.useState<string | null>(null);
  const utils = trpc.useUtils();
  React.useEffect(() => {
    if (open) {
      setForm(client ? { company: client.company, contactName: client.contactName, contactEmail: client.contactEmail, brandIds: client.brandIds } : { company: "", contactName: "", contactEmail: "", brandIds: [] });
      setErr(null);
    }
  }, [open, client]);
  const save = trpc.team.saveClient.useMutation({
    onSuccess: () => { toast.success(client ? "Client saved" : "Client added"); onClose(); void utils.team.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });
  const submit = () => {
    if (form.company.trim().length < 2) return setErr("Company is required");
    if (form.contactName.trim().length < 2) return setErr("Contact name is required");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail)) return setErr("Enter a valid contact email");
    if (form.brandIds.length === 0) return setErr("Assign at least one brand");
    setErr(null);
    save.mutate({ id: client?.id, ...form });
  };
  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{client ? "Edit client" : "Add client"}</DialogTitle>
          <DialogDescription>Clients review Reels for their assigned brands.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Company</Label><Input value={form.company} onChange={e => setForm(f => ({ ...f, company: e.target.value }))} /></div>
          <div className="space-y-1.5"><Label>Contact name</Label><Input value={form.contactName} onChange={e => setForm(f => ({ ...f, contactName: e.target.value }))} /></div>
          <div className="space-y-1.5"><Label>Contact email</Label><Input type="email" value={form.contactEmail} onChange={e => setForm(f => ({ ...f, contactEmail: e.target.value.trim() }))} /></div>
          <div className="space-y-1.5"><Label>Assigned brands</Label><BrandChecklist value={form.brandIds} onChange={v => setForm(f => ({ ...f, brandIds: v }))} /></div>
          {err && <p className="text-xs text-red-400">{err}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <LoadingButton loading={save.isPending} onClick={submit}>{client ? "Save client" : "Add client"}</LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function Team() {
  const search = new URLSearchParams(useSearch());
  const [, navigate] = useLocation();
  const [tab, setTab] = React.useState(search.get("tab") ?? "team");
  const members = trpc.team.members.useQuery();
  const invites = trpc.team.invites.useQuery(undefined, { refetchInterval: 15_000 });
  const clients = trpc.team.clients.useQuery(undefined, { refetchInterval: 15_000 });
  const { brands } = useBrand();
  const { openReel } = useReelSheet();
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [invitePreset, setInvitePreset] = React.useState<{ role?: StageRole; email?: string; clientId?: number; brandIds?: number[] } | undefined>();
  const [editMember, setEditMember] = React.useState<{ id: number; name: string; role: StageRole; brandIds: number[] | null } | null>(null);
  const [removeMember, setRemoveMember] = React.useState<{ id: number; name: string } | null>(null);
  const [revoke, setRevoke] = React.useState<{ id: number; email: string } | null>(null);
  const [clientDialog, setClientDialog] = React.useState<{ open: boolean; client: ClientRow | null }>({ open: false, client: null });
  const [delClient, setDelClient] = React.useState<ClientRow | null>(null);
  const utils = trpc.useUtils();

  React.useEffect(() => {
    if (search.get("invite") === "1") {
      setInvitePreset(undefined);
      setInviteOpen(true);
      navigate("/team", { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const brandName = (id: number) => brands.find(b => b.id === id)?.name ?? `Brand ${id}`;
  const onErr = (e: unknown) => toast.error(errMsg(e));
  const remove = trpc.team.removeMember.useMutation({ onSuccess: () => { toast.success("Member removed"); setRemoveMember(null); void utils.invalidate(); }, onError: onErr });
  const resend = trpc.team.resendInvite.useMutation({ onSuccess: r => { void copy(inviteUrl(r.token), "Invite renewed — new link copied"); void utils.team.invalidate(); }, onError: onErr });
  const revokeM = trpc.team.revokeInvite.useMutation({ onSuccess: () => { toast.success("Invite revoked"); setRevoke(null); void utils.team.invalidate(); }, onError: onErr });
  const deleteClient = trpc.team.deleteClient.useMutation({ onSuccess: () => { toast.success("Client deleted"); setDelClient(null); void utils.team.invalidate(); }, onError: onErr });

  const pendingCount = invites.data?.filter(i => i.status === "pending").length ?? 0;

  return (
    <>
      <PageHeader
        title="Clients & Team"
        description="Roles decide what everyone sees. Clients approve Reels at Captions & Approval."
        actions={
          <>
            <Button variant="secondary" onClick={() => setClientDialog({ open: true, client: null })}><Briefcase className="h-4 w-4" /> Add client</Button>
            <Button onClick={() => { setInvitePreset(undefined); setInviteOpen(true); }}><MailPlus className="h-4 w-4" /> Invite member</Button>
          </>
        }
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="team">Team ({members.data?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="invites">Invites{pendingCount ? ` (${pendingCount} pending)` : ""}</TabsTrigger>
          <TabsTrigger value="clients">Clients ({clients.data?.length ?? 0})</TabsTrigger>
        </TabsList>

        <TabsContent value="team" className="mt-4">
          {members.isLoading ? <Skeleton className="h-48" /> : (
            <div className="surface overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Member</TableHead><TableHead>Role</TableHead><TableHead className="hidden md:table-cell">Brands</TableHead><TableHead className="hidden sm:table-cell">Joined</TableHead><TableHead className="w-24 text-right">Actions</TableHead></TableRow></TableHeader>
                <TableBody>
                  {members.data?.map(m => (
                    <TableRow key={m.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <UserAvatar name={m.name} src={m.avatarUrl} className="h-8 w-8" />
                          <div className="min-w-0">
                            <div className="truncate font-semibold">{m.name}{m.isMe && <span className="ml-1.5 text-xs text-muted-foreground">(you)</span>}{m.isOwner && <Badge variant="outline" className="ml-2 text-[10px]">Owner</Badge>}</div>
                            <div className="truncate text-xs text-muted-foreground">{m.email}</div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell><Badge variant="outline" className={cn(m.role === "admin" && "border-tally/40 text-[#ffb39d]")}>{ROLE_LABEL[m.role]}</Badge></TableCell>
                      <TableCell className="hidden max-w-[260px] truncate text-xs text-muted-foreground md:table-cell">{m.role === "admin" || !m.brandIds ? "All brands" : m.brandIds.map(brandName).join(", ")}</TableCell>
                      <TableCell className="hidden text-xs text-muted-foreground sm:table-cell">{timeAgo(m.createdAt)}</TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Edit role" disabled={m.isOwner} onClick={() => setEditMember({ id: m.id, name: m.name, role: m.role, brandIds: m.brandIds })}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 hover:text-red-400" aria-label="Remove member" disabled={m.isOwner || m.isMe} onClick={() => setRemoveMember({ id: m.id, name: m.name })}><UserMinus className="h-3.5 w-3.5" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {members.data?.length === 1 && (
                <div className="border-t border-white/[0.06] p-6"><EmptyState icon={Users} title="It's just you so far" description="Invite producers, editors and client reviewers." action={<Button onClick={() => setInviteOpen(true)}><MailPlus className="h-4 w-4" /> Invite member</Button>} /></div>
              )}
            </div>
          )}
        </TabsContent>

        <TabsContent value="invites" className="mt-4">
          {invites.isLoading ? <Skeleton className="h-40" /> : invites.data?.length === 0 ? (
            <EmptyState icon={MailPlus} title="No invites yet" description="Invite someone and share the link." action={<Button onClick={() => setInviteOpen(true)}><MailPlus className="h-4 w-4" /> Invite member</Button>} />
          ) : (
            <div className="surface overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead className="hidden md:table-cell">Brands</TableHead><TableHead>Status</TableHead><TableHead className="hidden sm:table-cell">Expires</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                <TableBody>
                  {invites.data?.map(i => (
                    <TableRow key={i.id}>
                      <TableCell className="font-medium">{i.email}</TableCell>
                      <TableCell>{ROLE_LABEL[i.role]}</TableCell>
                      <TableCell className="hidden max-w-[220px] truncate text-xs text-muted-foreground md:table-cell">{i.role === "admin" ? "All brands" : i.brandIds.map(brandName).join(", ")}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={cn("capitalize", i.status === "pending" && "border-amber-500/30 text-amber-300", i.status === "accepted" && "border-emerald-500/30 text-emerald-300", i.status === "expired" && "border-red-500/30 text-red-300")}>{i.status}</Badge>
                      </TableCell>
                      <TableCell className="hidden text-xs text-muted-foreground sm:table-cell">{new Date(i.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          {i.status === "pending" && <Button variant="ghost" size="sm" className="h-8" onClick={() => void copy(inviteUrl(i.token))}><Copy className="h-3.5 w-3.5" /> Copy</Button>}
                          {i.status !== "accepted" && <LoadingButton variant="ghost" size="sm" className="h-8" loading={resend.isPending && resend.variables?.id === i.id} onClick={() => resend.mutate({ id: i.id })}><RefreshCw className="h-3.5 w-3.5" /> Resend</LoadingButton>}
                          {i.status !== "accepted" && <Button variant="ghost" size="sm" className="h-8 hover:text-red-400" onClick={() => setRevoke({ id: i.id, email: i.email })}><Trash2 className="h-3.5 w-3.5" /> Revoke</Button>}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="clients" className="mt-4">
          {clients.isLoading ? <Skeleton className="h-40" /> : clients.data?.length === 0 ? (
            <EmptyState icon={Briefcase} title="No clients yet" description="Add a client company, then invite their reviewer." action={<Button onClick={() => setClientDialog({ open: true, client: null })}><Plus className="h-4 w-4" /> Add client</Button>} />
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {clients.data?.map(c => (
                <div key={c.id} className="surface p-5">
                  <div className="flex items-start gap-3">
                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/[0.05]"><Briefcase className="h-5 w-5 text-tally" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold">{c.company}</div>
                      <div className="text-xs text-muted-foreground">{c.contactName} · {c.contactEmail}</div>
                    </div>
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Edit client" onClick={() => setClientDialog({ open: true, client: c })}><Pencil className="h-3.5 w-3.5" /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 hover:text-red-400" aria-label="Delete client" onClick={() => setDelClient(c)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">{c.brandIds.map(id => <Badge key={id} variant="outline" className="text-[11px]">{brandName(id)}</Badge>)}</div>
                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Reviewer: {c.reviewer ? <span className="font-semibold text-foreground">{c.reviewer.name}</span> : "not invited"}</span>
                    {!c.reviewer && <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={() => { setInvitePreset({ role: "client", email: c.contactEmail, clientId: c.id, brandIds: c.brandIds }); setInviteOpen(true); }}><MailPlus className="h-3 w-3" /> Invite reviewer</Button>}
                  </div>
                  <div className="mt-4 border-t border-white/[0.06] pt-3">
                    <div className="day-label mb-2">Awaiting their approval ({c.awaiting.length})</div>
                    {c.awaiting.length === 0 ? <p className="text-xs text-muted-foreground">Nothing waiting.</p> : (
                      <div className="space-y-1.5">
                        {c.awaiting.map(r => (
                          <button key={r.id} onClick={() => openReel(r.id, 6)} className="flex w-full items-center gap-2 rounded-lg border border-white/[0.06] px-3 py-2 text-left text-sm hover:bg-white/[0.03]">
                            <span className="flex-1 truncate">{r.title}</span>
                            <StatusBadge status={r.effectiveStatus} />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} preset={invitePreset} />
      <MemberDialog member={editMember} onClose={() => setEditMember(null)} />
      <ClientDialog open={clientDialog.open} client={clientDialog.client} onClose={() => setClientDialog({ open: false, client: null })} />
      <ConfirmDialog open={!!removeMember} onOpenChange={o => !o && setRemoveMember(null)} destructive title={`Remove ${removeMember?.name}?`} description="They lose access to this studio immediately." confirmLabel="Remove member" loading={remove.isPending} onConfirm={() => { if (removeMember) remove.mutate({ memberId: removeMember.id }); }} />
      <ConfirmDialog open={!!revoke} onOpenChange={o => !o && setRevoke(null)} destructive title="Revoke this invite?" description={`The link sent to ${revoke?.email} stops working.`} confirmLabel="Revoke invite" loading={revokeM.isPending} onConfirm={() => { if (revoke) revokeM.mutate({ id: revoke.id }); }} />
      <ConfirmDialog open={!!delClient} onOpenChange={o => !o && setDelClient(null)} destructive title={`Delete ${delClient?.company}?`} description="The client record is removed. Their reviewer account keeps its member role until you remove it in Team." confirmLabel="Delete client" loading={deleteClient.isPending} onConfirm={() => { if (delClient) deleteClient.mutate({ id: delClient.id }); }} />
    </>
  );
}
