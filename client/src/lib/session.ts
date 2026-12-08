import { trpc } from "@/lib/trpc";
import { TRPCClientError } from "@trpc/client";
import { useCallback } from "react";
import { clearToken } from "./token";
import type { NavKey, StageRole } from "@shared/stages";
import { ROLE_NAV } from "@shared/stages";

export function useSession() {
  const q = trpc.auth.session.useQuery(undefined, { staleTime: 30_000, retry: false });
  const logoutM = trpc.auth.logout.useMutation();
  const logout = useCallback(async (to: string = "/login", flash: string | null = "Logged out") => {
    try {
      await logoutM.mutateAsync();
    } finally {
      clearToken();
      // One clean full navigation: avoids racing the global UNAUTHORIZED redirect
      // and drops every cached query of the previous session.
      if (flash) sessionStorage.setItem("cb_flash", flash);
      window.location.replace(to);
    }
  }, [logoutM]);
  const role = (q.data?.role ?? null) as StageRole | null;
  return {
    loading: q.isLoading,
    session: q.data ?? null,
    user: q.data?.user ?? null,
    role,
    workspace: q.data?.workspace ?? null,
    can: (nav: NavKey) => (role ? ROLE_NAV[role].includes(nav) : false),
    logout,
    loggingOut: logoutM.isPending,
    refetch: q.refetch,
  };
}

/** Human-readable message from a tRPC / zod / fetch error. */
export function errMsg(error: unknown): string {
  if (error instanceof TRPCClientError || error instanceof Error) {
    const m = error.message;
    try {
      const parsed = JSON.parse(m);
      if (Array.isArray(parsed) && parsed[0]?.message) return parsed[0].message;
    } catch {
      /* not json */
    }
    return m || "Something went wrong";
  }
  return "Something went wrong";
}

export function initials(name?: string | null) {
  return (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0]!.toUpperCase())
    .join("");
}

export function timeAgo(date: Date | string | number) {
  const d = new Date(date).getTime();
  const s = Math.round((Date.now() - d) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.round(h / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
