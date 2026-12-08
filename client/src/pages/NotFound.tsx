import { Button } from "@/components/ui/button";
import { ArrowLeft, Home } from "lucide-react";
import { useEffect } from "react";
import { useLocation } from "wouter";

// Hosting answers this path with HTTP 404 while still serving the app.
const NOT_FOUND_PATH = "/404";

// Render for unknown routes and for items the server confirmed missing (e.g. `/page/:id`).
// The redirect is irreversible: never render while loading, on other errors, or before auth resolves.
export default function NotFound() {
  const [, setLocation] = useLocation();

  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.appendChild(robots);

    // Full-page navigation: a client-side route change sends no request, so no 404 status.
    if (window.location.pathname.replace(/\/$/, "") !== NOT_FOUND_PATH) {
      window.location.replace(NOT_FOUND_PATH);
    }

    return () => robots.remove();
  }, []);

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background px-4 text-foreground">
      <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-card p-8 text-center shadow-2xl">
        <img src="/logo.png" alt="ContentBrisk" className="mx-auto mb-6 h-12 w-12 rounded-full" />
        <div className="day-label mb-2 flex items-center justify-center gap-2">
          <span className="tally-dot" /> Off air
        </div>
        <h1 className="mb-2 text-4xl font-bold tracking-tight">404</h1>
        <h2 className="mb-3 text-lg font-semibold">Page not found</h2>
        <p className="mb-8 text-sm leading-relaxed text-muted-foreground">
          This page doesn’t exist. It may have been moved or deleted.
        </p>
        <div id="not-found-button-group" className="flex flex-col justify-center gap-3 sm:flex-row">
          <Button variant="secondary" onClick={() => window.history.length > 1 ? window.history.back() : setLocation("/")}>
            <ArrowLeft className="h-4 w-4" /> Go back
          </Button>
          <Button onClick={() => setLocation("/dashboard")}>
            <Home className="h-4 w-4" /> Go to dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}
