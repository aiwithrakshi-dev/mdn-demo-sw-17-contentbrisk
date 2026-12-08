import { Wordmark } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { STAGES } from "@shared/stages";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clapperboard,
  FolderTree,
  KanbanSquare,
  Megaphone,
  Sparkles,
  Store,
  UserRound,
  Users,
} from "lucide-react";
import * as React from "react";
import { Link } from "wouter";

const STAGE_COPY: Record<number, string> = {
  1: "30 live topics researched, 7 picked",
  2: "Kannada script, hook, takeaway, shot list",
  3: "ElevenLabs voice + HeyGen presenter",
  4: "Tool demos mapped to every shot",
  5: "Presenter, voice and demos combined",
  6: "Captions, checklist, client sign-off",
  7: "One Reel per day per platform",
};

function Nav() {
  const { user, loading } = useSession();
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-background/80 backdrop-blur">
      <div className="container flex h-16 items-center justify-between">
        <Link href="/"><Wordmark /></Link>
        <nav className="hidden items-center gap-7 text-sm text-muted-foreground md:flex">
          <a href="#how" className="hover:text-foreground">How it works</a>
          <a href="#features" className="hover:text-foreground">Features</a>
          <a href="#who" className="hover:text-foreground">Who it's for</a>
        </nav>
        <div className="flex items-center gap-2">
          {loading ? null : user ? (
            <Button asChild><Link href="/dashboard">Go to Dashboard <ArrowRight className="h-4 w-4" /></Link></Button>
          ) : (
            <>
              <Button asChild variant="ghost"><Link href="/login">Log in</Link></Button>
              <Button asChild><Link href="/signup">Get Started</Link></Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

function ControlRoomPreview() {
  const reduce = useReducedMotion();
  const [active, setActive] = React.useState(2);
  React.useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setActive(a => (a % 7) + 1), 1600);
    return () => clearInterval(t);
  }, [reduce]);
  const cards = [
    { t: "NotebookLM in Kannada", s: 7, st: "Scheduled" },
    { t: "Gemini in Sheets", s: 6, st: "Awaiting client" },
    { t: "ElevenLabs Kannada voice", s: 5, st: "Changes requested" },
    { t: "Perplexity for students", s: 3, st: "On track" },
  ];
  return (
    <div className="relative">
      <div className="absolute -inset-6 rounded-[28px] bg-tally/10 blur-3xl" aria-hidden />
      <div className="surface relative overflow-hidden p-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span className="tally-dot" /> {STAGES[active - 1].dayFull}: {STAGES[active - 1].name}
          </div>
          <span className="text-xs tabular-nums text-muted-foreground">28 / 49 steps</span>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1.5">
          {STAGES.map(s => (
            <div key={s.n} className={cn("rounded-md px-1 py-2 text-center transition-colors duration-500", s.n === active ? "bg-tally text-white" : s.n < active ? "bg-white/[0.08] text-zinc-300" : "bg-white/[0.03] text-muted-foreground")}>
              <div className="text-[10px] font-bold uppercase tracking-wider">{s.day}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 space-y-2">
          {cards.map((c, i) => (
            <motion.div
              key={c.t}
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.15 + i * 0.1 }}
              className="flex items-center gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5"
            >
              <Clapperboard className="h-4 w-4 shrink-0 text-tally" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold">{c.t}</div>
                <div className="text-[11px] text-muted-foreground">{STAGES[c.s - 1].name} · {c.s}/7</div>
              </div>
              <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold", c.st === "Scheduled" ? "bg-tally/15 text-[#ff9b7e]" : c.st === "Changes requested" ? "bg-amber-500/15 text-amber-300" : c.st === "Awaiting client" ? "bg-sky-500/15 text-sky-300" : "bg-emerald-500/15 text-emerald-300")}>{c.st}</span>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PipelineTrack() {
  const reduce = useReducedMotion();
  return (
    <div className="relative">
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.07] bg-card">
        {!reduce && (
          <div aria-hidden className="pointer-events-none absolute inset-y-0 w-[12%] bg-gradient-to-r from-transparent via-tally/20 to-transparent" style={{ animation: "pipeline-sweep 5.5s linear infinite" }} />
        )}
        <ol className="grid grid-cols-1 divide-y divide-white/[0.06] sm:grid-cols-7 sm:divide-x sm:divide-y-0">
          {STAGES.map((s, i) => (
            <motion.li
              key={s.n}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.08 }}
              className="relative p-4 sm:p-5"
            >
              <div className="day-label text-tally">{s.day}</div>
              <div className="mt-2 text-[15px] font-bold leading-tight">{s.name}</div>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{STAGE_COPY[s.n]}</p>
              <div className="mt-3 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">{s.owner}</div>
            </motion.li>
          ))}
        </ol>
      </div>
    </div>
  );
}

const FEATURES = [
  { icon: Sparkles, title: "Trending", body: "Live web search + AI, guided by your brand profile and niche instructions. 30 fact-checked topics with real sources, scored and ready to pick.", span: "md:col-span-2" },
  { icon: KanbanSquare, title: "Pipeline", body: "A week board of 7 Reels × 7 stages. Cards only move forward when the work is really done.", span: "" },
  { icon: FolderTree, title: "Library", body: "Every upload auto-files into Brand → Week → Reel → Stage, with previews for video, audio and scripts.", span: "" },
  { icon: Building2, title: "Brands", body: "Logos, colors, fonts, language, platforms, audience and tone — the profile that steers every AI step.", span: "" },
  { icon: Users, title: "Clients & Team", body: "Producers, editors and client reviewers each see exactly their part. Clients approve or request changes in one click.", span: "" },
];

export default function Landing() {
  const { user } = useSession();
  const primary = user ? { href: "/dashboard", label: "Go to Dashboard" } : { href: "/signup", label: "Get Started" };
  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <section className="grid-bg relative overflow-hidden border-b border-white/[0.06]">
        <div className="container grid items-center gap-12 py-16 md:py-24 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-muted-foreground">
              <span className="tally-dot" /> Seven days. Seven Reels. Zero guesswork.
            </motion.div>
            <motion.h1 initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="mt-6 text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-[64px]">
              ContentBrisk: your AI content studio.
              <span className="mt-2 block text-muted-foreground">From trending topic to published Reel in <span className="text-tally">7 days.</span></span>
            </motion.h1>
            <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }} className="mt-6 max-w-xl text-base leading-relaxed text-muted-foreground">
              Find what's trending, pick seven topics, and run them through a production week — script, voice, avatar, demos, rough cut, captions and client approval — until every Reel is scheduled.
            </motion.p>
            <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 }} className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="h-12 px-6 text-[15px]"><Link href={primary.href}>{primary.label} <ArrowRight className="h-4 w-4" /></Link></Button>
              {!user && <Button asChild size="lg" variant="outline" className="h-12 px-6 text-[15px]"><Link href="/login">Log in</Link></Button>}
            </motion.div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
              {["Instagram Reels", "YouTube Shorts", "Kannada · English · Hindi"].map(t => (
                <span key={t} className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-tally" /> {t}</span>
              ))}
            </div>
          </div>
          <ControlRoomPreview />
        </div>
      </section>

      <section id="how" className="container py-20">
        <div className="mb-10 max-w-2xl">
          <div className="day-label text-tally">How it works</div>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight md:text-4xl">One week, one rhythm. Monday research to Sunday schedule.</h2>
          <p className="mt-3 text-muted-foreground">Each day owns one stage. Each stage has an owner and a clear definition of done.</p>
        </div>
        <PipelineTrack />
      </section>

      <section id="features" className="border-y border-white/[0.06] bg-white/[0.012] py-20">
        <div className="container">
          <div className="mb-10 max-w-2xl">
            <div className="day-label text-tally">Features</div>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight md:text-4xl">Everything a Reel needs, in one connected studio.</h2>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {FEATURES.map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.06 }}
                className={cn("surface group p-6 transition-colors hover:border-tally/30", f.span)}
              >
                <f.icon className="h-6 w-6 text-tally" />
                <h3 className="mt-5 text-lg font-bold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
              </motion.div>
            ))}
            <div className="surface flex flex-col justify-between bg-gradient-to-br from-tally/15 to-transparent p-6">
              <BadgeCheck className="h-6 w-6 text-tally" />
              <p className="mt-5 text-sm leading-relaxed text-zinc-300">Bring your own OpenAI, Anthropic, Gemini, OpenRouter, Apify or Firecrawl keys — or use the built-in AI. Trending always works.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="who" className="container py-20">
        <div className="mb-10 max-w-2xl">
          <div className="day-label text-tally">Who it's for</div>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight md:text-4xl">Built for people who ship short-form every single week.</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {[
            { icon: UserRound, t: "Creators", b: "Run a daily Reel habit without a daily scramble. Research, script and schedule from one board." },
            { icon: Megaphone, t: "Agencies", b: "Many brands, one team. Roles keep editors on edits and clients on approvals." },
            { icon: Store, t: "Brands", b: "On-brand language, tone and visuals baked into every AI step, with sign-off before anything goes live." },
          ].map(x => (
            <div key={x.t} className="surface p-6">
              <x.icon className="h-6 w-6 text-tally" />
              <h3 className="mt-5 text-lg font-bold">{x.t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{x.b}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="container pb-20">
        <div className="relative overflow-hidden rounded-3xl border border-tally/25 bg-gradient-to-br from-tally/20 via-tally/[0.06] to-transparent p-10 md:p-14">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-extrabold tracking-tight md:text-4xl">Your next seven Reels are already trending.</h2>
            <p className="mt-3 text-zinc-300">Set up a brand in two minutes and run your first research today.</p>
            <Button asChild size="lg" className="mt-8 h-12 px-6"><Link href={primary.href}>{primary.label} <ArrowRight className="h-4 w-4" /></Link></Button>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/[0.06]">
        <div className="container flex flex-col items-start justify-between gap-6 py-10 md:flex-row md:items-center">
          <div>
            <Wordmark />
            <p className="mt-3 text-xs text-muted-foreground">AI content studio for Instagram Reels and YouTube Shorts.</p>
          </div>
          <div className="flex flex-wrap gap-6 text-sm text-muted-foreground">
            <a href="#how" className="hover:text-foreground">How it works</a>
            <a href="#features" className="hover:text-foreground">Features</a>
            <a href="#who" className="hover:text-foreground">Who it's for</a>
            {user ? <Link href="/dashboard" className="hover:text-foreground">Dashboard</Link> : <><Link href="/login" className="hover:text-foreground">Log in</Link><Link href="/signup" className="hover:text-foreground">Sign up</Link></>}
          </div>
          <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} ContentBrisk Beta</p>
        </div>
      </footer>
    </div>
  );
}
