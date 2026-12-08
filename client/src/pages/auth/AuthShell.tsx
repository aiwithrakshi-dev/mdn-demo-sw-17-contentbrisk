import { Wordmark } from "@/components/app/common";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { STAGES } from "@shared/stages";
import { Eye, EyeOff } from "lucide-react";
import * as React from "react";
import { Link } from "wouter";

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_minmax(0,540px)]">
      <aside className="grid-bg relative hidden flex-col justify-between border-r border-white/[0.06] p-10 lg:flex">
        <Link href="/"><Wordmark /></Link>
        <div>
          <div className="day-label text-tally">The production week</div>
          <ol className="mt-5 space-y-3">
            {STAGES.map(s => (
              <li key={s.n} className="flex items-center gap-4">
                <span className="w-10 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">{s.day}</span>
                <span className="h-px flex-1 bg-white/10" />
                <span className="text-sm font-semibold text-zinc-300">{s.name}</span>
              </li>
            ))}
          </ol>
        </div>
        <p className="text-xs text-muted-foreground">Seven days. Seven Reels. Zero guesswork.</p>
      </aside>
      <main className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-[400px]">
          <Link href="/" className="mb-10 inline-block lg:hidden"><Wordmark /></Link>
          <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-8 text-center text-sm text-muted-foreground">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

export function FormField({ id, label, error, children, aside }: { id: string; label: string; error?: string | null; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label htmlFor={id} className="text-[13px] font-semibold">{label}</Label>
        {aside}
      </div>
      {children}
      {error && <p id={`${id}-error`} className="text-xs font-medium text-red-400">{error}</p>}
    </div>
  );
}

export function PasswordInput({ id, value, onChange, onBlur, invalid, autoComplete, placeholder }: { id: string; value: string; onChange: (v: string) => void; onBlur?: () => void; invalid?: boolean; autoComplete?: string; placeholder?: string }) {
  const [show, setShow] = React.useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={show ? "text" : "password"}
        value={value}
        onChange={e => onChange(e.target.value)}
        onBlur={onBlur}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        className={cn("h-11 pr-10", invalid && "border-red-500/60")}
      />
      <button type="button" onClick={() => setShow(s => !s)} className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground" aria-label={show ? "Hide password" : "Show password"}>
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function passwordError(pw: string): string | null {
  if (pw.length < 8) return "Password must be at least 8 characters";
  if (!/[A-Za-z]/.test(pw)) return "Password must contain a letter";
  if (!/[0-9]/.test(pw)) return "Password must contain a number";
  return null;
}

/** Only allow same-origin relative redirects. */
export function safeNext(raw: string | null): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}
