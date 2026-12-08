import { trpc } from "@/lib/trpc";
import { UNAUTHED_ERR_MSG } from "@shared/const";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import "./index.css";
import { authHeaders, isPublicPath, loginUrlFor } from "./lib/token";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) => {
        if (error instanceof TRPCClientError && ["UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND", "BAD_REQUEST", "PRECONDITION_FAILED"].includes(error.data?.code)) return false;
        return count < 2;
      },
      refetchOnWindowFocus: true,
    },
  },
});

const handleAuthErrors = (error: unknown) => {
  if (!(error instanceof TRPCClientError) || typeof window === "undefined") return;
  const path = window.location.pathname + window.location.search;
  if (error.message === UNAUTHED_ERR_MSG && !isPublicPath(window.location.pathname)) {
    window.location.replace(loginUrlFor(path));
  } else if (error.message === "NO_WORKSPACE" && window.location.pathname !== "/onboarding" && !isPublicPath(window.location.pathname)) {
    window.location.replace("/onboarding");
  }
};

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") handleAuthErrors(event.query.state.error);
});
queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") handleAuthErrors(event.mutation.state.error);
});

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      headers() {
        return authHeaders();
      },
      fetch(input, init) {
        return globalThis.fetch(input, { ...(init ?? {}), credentials: "include" });
      },
    }),
  ],
});

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>,
);
