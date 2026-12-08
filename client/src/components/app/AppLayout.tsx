import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BrandProvider, useBrand } from "@/contexts/BrandContext";
import { Skeleton } from "@/components/ui/skeleton";
import { ReelSheetContext } from "@/contexts/ReelSheetContext";
import { errMsg, useSession } from "@/lib/session";
import { loginUrlFor } from "@/lib/token";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ROLE_LABEL, STAGES, todayStr, weekdayIndex, type NavKey } from "@shared/stages";
import {
  Building2,
  Check,
  CheckCircle2,
  ChevronsUpDown,
  FolderOpen,
  KanbanSquare,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  Sparkles,
  UserCircle2,
  Users,
} from "lucide-react";
import * as React from "react";
import { Link, useLocation } from "wouter";
import { toast } from "sonner";
import { FullPageLoader, UserAvatar, Wordmark } from "./common";
import { ReelSheet } from "./ReelSheet";

const NAV: { key: NavKey; label: string; href: string; icon: typeof LayoutDashboard }[] = [
  { key: "dashboard", label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { key: "trending", label: "Trending", href: "/trending", icon: Sparkles },
  { key: "pipeline", label: "Pipeline", href: "/pipeline", icon: KanbanSquare },
  { key: "approvals", label: "Approvals", href: "/approvals", icon: CheckCircle2 },
  { key: "library", label: "Library", href: "/library", icon: FolderOpen },
  { key: "brands", label: "Brands", href: "/brands", icon: Building2 },
  { key: "team", label: "Clients & Team", href: "/team", icon: Users },
  { key: "settings", label: "Settings", href: "/settings", icon: Settings },
];

function BrandSwitcher() {
  const { brands, brand, setBrandId, loading } = useBrand();
  const { can } = useSession();
  const [, navigate] = useLocation();
  if (loading) return <Skeleton className="h-[50px] w-full rounded-lg" />;
  if (!brand) {
    return can("brands") ? (
      <button onClick={() => navigate("/brands?new=1")} className="flex w-full items-center gap-2 rounded-lg border border-dashed border-white/15 px-3 py-2.5 text-sm text-muted-foreground hover:text-foreground">
        <Plus className="h-4 w-4" /> Create a brand
      </button>
    ) : (
      <div className="rounded-lg border border-white/10 px-3 py-2.5 text-xs text-muted-foreground">No brands assigned yet</div>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex w-full items-center gap-2.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06]" aria-label="Switch brand">
          <BrandLogo name={brand.name} src={brand.logoUrl} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold">{brand.name}</span>
            <span className="block text-[11px] text-muted-foreground">{brand.language ?? "—"} · {brand.completion.percent}% profile</span>
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[--radix-dropdown-menu-trigger-width] min-w-64" align="start">
        <DropdownMenuLabel className="day-label">Brands</DropdownMenuLabel>
        {brands.map(b => (
          <DropdownMenuItem key={b.id} onClick={() => { setBrandId(b.id); toast.success(`Switched to ${b.name}`); }} className="gap-2.5">
            <BrandLogo name={b.name} src={b.logoUrl} size="sm" />
            <span className="flex-1 truncate">{b.name}</span>
            {b.id === brand.id && <Check className="h-4 w-4 text-tally" />}
          </DropdownMenuItem>
        ))}
        {can("brands") && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate("/brands?new=1")}>
              <Plus className="h-4 w-4" /> New brand
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function BrandLogo({ name, src, size = "md" }: { name: string; src?: string | null; size?: "sm" | "md" | "lg" }) {
  const cls = size === "sm" ? "h-6 w-6 rounded-md text-[9px]" : size === "lg" ? "h-12 w-12 rounded-xl text-sm" : "h-8 w-8 rounded-lg text-[10px]";
  return src ? (
    <img src={src} alt={`${name} logo`} className={cn(cls, "shrink-0 border border-white/10 object-cover")} />
  ) : (
    <span className={cn(cls, "grid shrink-0 place-items-center border border-white/10 bg-zinc-800 font-bold text-zinc-300")}>
      {name.split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase()}
    </span>
  );
}

function ProfileMenu() {
  const { user, role, session, logout, workspace } = useSession();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const switchWs = trpc.auth.switchWorkspace.useMutation({
    onSuccess: async () => {
      localStorage.removeItem("cb_brand");
      await utils.invalidate();
      toast.success("Workspace switched");
      navigate("/dashboard");
    },
    onError: e => toast.error(errMsg(e)),
  });
  if (!user) return null;
  const memberships = session?.memberships ?? [];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-white/[0.05]" aria-label="Profile menu">
          <UserAvatar name={user.name} src={user.avatarUrl} className="h-8 w-8" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold">{user.name}</span>
            <span className="block truncate text-[11px] text-muted-foreground">{role ? ROLE_LABEL[role] : ""} · {workspace?.name}</span>
          </span>
          <ChevronsUpDown className="h-4 w-4 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-64">
        <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">{user.email}</DropdownMenuLabel>
        <DropdownMenuItem onClick={() => navigate("/profile")}>
          <UserCircle2 className="h-4 w-4" /> Profile
        </DropdownMenuItem>
        {memberships.length > 1 && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Building2 className="mr-2 h-4 w-4" /> Switch workspace
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {memberships.map(m => (
                <DropdownMenuItem key={m.workspaceId} disabled={switchWs.isPending} onClick={() => switchWs.mutate({ workspaceId: m.workspaceId })}>
                  <span className="flex-1">{m.name}</span>
                  {m.workspaceId === workspace?.id && <Check className="h-4 w-4 text-tally" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={async () => {
            toast.loading("Logging out…");
            await logout();
          }}
        >
          <LogOut className="h-4 w-4" /> Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NavLinks() {
  const { can, role } = useSession();
  const [location] = useLocation();
  const { setOpenMobile } = useSidebar();
  const approvals = trpc.team.approvals.useQuery({ brandId: null }, { enabled: role === "admin" || role === "client", refetchInterval: 15_000 });
  return (
    <SidebarMenu>
      {NAV.filter(n => can(n.key)).map(item => {
        const active = location === item.href || location.startsWith(item.href + "/");
        return (
          <SidebarMenuItem key={item.key}>
            <SidebarMenuButton asChild isActive={active} className={cn("h-9 gap-3 text-[13.5px]", active && "bg-white/[0.07] font-semibold text-white")}>
              <Link href={item.href} onClick={() => setOpenMobile(false)}>
                <item.icon className={cn("h-4 w-4", active && "text-tally")} />
                <span>{item.label}</span>
              </Link>
            </SidebarMenuButton>
            {item.key === "approvals" && (approvals.data?.length ?? 0) > 0 && (
              <SidebarMenuBadge className="bg-tally/20 text-[#ff9b7e]">{approvals.data!.length}</SidebarMenuBadge>
            )}
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}

function TodayStrip() {
  const idx = weekdayIndex(todayStr());
  const s = STAGES[idx - 1];
  return (
    <div className="mx-2 rounded-lg border border-white/[0.07] bg-white/[0.02] p-3">
      <div className="day-label flex items-center gap-2">
        <span className="tally-dot" /> On air today
      </div>
      <div className="mt-1.5 text-[13px] font-semibold">{s.dayFull}: {s.name}</div>
      <div className="mt-2 flex gap-1">
        {STAGES.map(st => (
          <span key={st.n} className={cn("h-1 flex-1 rounded-full", st.n < idx ? "bg-white/30" : st.n === idx ? "bg-tally" : "bg-white/10")} />
        ))}
      </div>
    </div>
  );
}

/** Pages depend on the selected brand — never render them (and their empty states) before the brand list arrives. */
function BrandGate({ children }: { children: React.ReactNode }) {
  const { loading } = useBrand();
  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-24 rounded-xl" />)}
        </div>
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }
  return <>{children}</>;
}

function Shell({ children }: { children: React.ReactNode }) {
  const [reel, setReel] = React.useState<{ id: number; stage?: number } | null>(null);
  const ctx = React.useMemo(
    () => ({
      openReel: (id: number, stage?: number) => setReel({ id, stage }),
      closeReel: () => setReel(null),
      reelId: reel?.id ?? null,
      stage: reel?.stage ?? null,
    }),
    [reel],
  );
  return (
    <ReelSheetContext.Provider value={ctx}>
      <SidebarProvider>
        <Sidebar className="border-r border-sidebar-border">
          <SidebarHeader className="gap-4 p-3 pt-4">
            <Link href="/dashboard" className="px-1">
              <Wordmark />
            </Link>
            <BrandSwitcher />
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel className="day-label">Studio</SidebarGroupLabel>
              <SidebarGroupContent>
                <NavLinks />
              </SidebarGroupContent>
            </SidebarGroup>
            <div className="mt-auto pb-2">
              <TodayStrip />
            </div>
          </SidebarContent>
          <SidebarFooter className="border-t border-sidebar-border p-2">
            <ProfileMenu />
          </SidebarFooter>
        </Sidebar>
        <SidebarInset className="min-w-0 bg-background">
          <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-white/[0.06] bg-background/85 px-3 backdrop-blur md:hidden">
            <SidebarTrigger />
            <Wordmark compact />
            <span className="text-sm font-bold">ContentBrisk</span>
          </header>
          <div className="mx-auto w-full max-w-[1500px] min-w-0 px-4 py-6 md:px-8 md:py-8">
            <BrandGate>{children}</BrandGate>
          </div>
        </SidebarInset>
        <ReelSheet />
      </SidebarProvider>
    </ReelSheetContext.Provider>
  );
}

/** Protected app area: requires login and a workspace; enforces role nav access. */
export function AppLayout({ children, nav }: { children: React.ReactNode; nav: NavKey }) {
  const { loading, user, workspace, can } = useSession();
  const [location, navigate] = useLocation();

  React.useEffect(() => {
    if (loading) return;
    if (!user) window.location.replace(loginUrlFor(location + window.location.search));
    else if (!workspace) navigate("/onboarding");
  }, [loading, user, workspace, location, navigate]);

  if (loading || !user || !workspace) return <FullPageLoader />;
  return (
    <BrandProvider>
      <Shell>{can(nav) ? children : <NoAccess />}</Shell>
    </BrandProvider>
  );
}

function NoAccess() {
  return (
    <div className="surface mx-auto mt-16 max-w-md p-8 text-center">
      <h2 className="text-lg font-bold">This area isn't part of your role</h2>
      <p className="mt-2 text-sm text-muted-foreground">Ask a studio admin if you need access.</p>
      <Link href="/dashboard" className="mt-5 inline-flex rounded-lg bg-tally px-4 py-2 text-sm font-semibold text-white">Back to dashboard</Link>
    </div>
  );
}
