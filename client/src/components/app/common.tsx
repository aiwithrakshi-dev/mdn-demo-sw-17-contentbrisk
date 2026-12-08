import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/session";
import { STATUS_LABEL, type EffectiveStatus } from "@shared/stages";
import { Loader2, type LucideIcon } from "lucide-react";
import * as React from "react";

type ButtonProps = React.ComponentProps<typeof Button>;

export function LoadingButton({ loading, children, disabled, ...props }: ButtonProps & { loading?: boolean }) {
  return (
    <Button disabled={disabled || loading} {...props}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </Button>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <Empty className={cn("border border-dashed border-white/10 bg-white/[0.015]", className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon className="h-5 w-5 text-tally" />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  destructive,
  loading,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  children?: React.ReactNode;
}) {
  return (
    <AlertDialog open={open} onOpenChange={o => !loading && onOpenChange(o)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription asChild><div>{description}</div></AlertDialogDescription>}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>Cancel</AlertDialogCancel>
          <LoadingButton variant={destructive ? "destructive" : "default"} loading={loading} onClick={() => void onConfirm()}>
            {confirmLabel}
          </LoadingButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const STATUS_STYLE: Record<EffectiveStatus, string> = {
  on_track: "bg-emerald-500/12 text-emerald-300 border-emerald-500/20",
  overdue: "bg-red-500/12 text-red-300 border-red-500/25",
  changes_requested: "bg-amber-500/12 text-amber-300 border-amber-500/25",
  approved: "bg-sky-500/12 text-sky-300 border-sky-500/25",
  scheduled: "bg-tally/15 text-[#ff9b7e] border-tally/30",
};

export function StatusBadge({ status, className }: { status: EffectiveStatus; className?: string }) {
  return (
    <Badge variant="outline" className={cn("h-5 rounded-md px-1.5 text-[10.5px] font-semibold", STATUS_STYLE[status], className)}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

export function UserAvatar({ name, src, className }: { name?: string | null; src?: string | null; className?: string }) {
  return (
    <Avatar className={cn("h-7 w-7 border border-white/10", className)}>
      {src && <AvatarImage src={src} alt={name ?? ""} className="object-cover" />}
      <AvatarFallback className="bg-zinc-800 text-[10px] font-semibold text-zinc-200">{initials(name)}</AvatarFallback>
    </Avatar>
  );
}

export function AvatarStack({ people, max = 3, size = "h-6 w-6" }: { people: { id: number; name: string; avatarUrl?: string | null }[]; max?: number; size?: string }) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <div className="flex items-center -space-x-1.5">
      {shown.map(p => (
        <Tooltip key={p.id}>
          <TooltipTrigger asChild>
            <span>
              <UserAvatar name={p.name} src={p.avatarUrl} className={cn(size, "ring-2 ring-card")} />
            </span>
          </TooltipTrigger>
          <TooltipContent>{p.name}</TooltipContent>
        </Tooltip>
      ))}
      {rest > 0 && <span className={cn(size, "grid place-items-center rounded-full bg-zinc-800 text-[10px] ring-2 ring-card")}>+{rest}</span>}
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; eyebrow?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="day-label mb-2 flex items-center gap-2">{eyebrow}</div>}
        <h1 className="text-2xl font-extrabold tracking-tight md:text-[28px]">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Wordmark({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <img src="/logo.png" alt="ContentBrisk logo" className="h-8 w-8 rounded-full" />
      {!compact && (
        <span className="flex items-center gap-1.5 text-[17px] font-extrabold tracking-tight text-white">
          ContentBrisk
          <span className="rounded-[5px] bg-tally px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-wider text-white">Beta</span>
        </span>
      )}
    </span>
  );
}

export function FullPageLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
      <Loader2 className="h-6 w-6 animate-spin text-tally" />
      {label}
    </div>
  );
}

export function StatCard({ label, value, hint, icon: Icon, accent, onClick }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon: LucideIcon; accent?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "surface group flex w-full flex-col gap-3 p-4 text-left transition-colors hover:border-white/15",
        accent && "border-tally/30 bg-gradient-to-br from-tally/[0.12] to-transparent",
      )}
    >
      <div className="flex items-center justify-between">
        <span className="day-label">{label}</span>
        <Icon className={cn("h-4 w-4 text-muted-foreground", accent && "text-tally")} />
      </div>
      <div className="text-[28px] font-extrabold leading-none tabular-nums">{value}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </button>
  );
}
