# ContentBrisk Beta — Implementation Plan

## Approach
React 19 + Tailwind 4 + tRPC + Drizzle (MySQL) + Express on the web-db-user starter. The user explicitly requested
email/password auth, so Manus OAuth is replaced by self-managed auth (scrypt hashes, JWT session cookie `cb_session`
with `SameSite=None; Secure`, plus Bearer-token fallback for iframe Preview where third-party cookies are blocked).

- **Tenancy**: `workspaces` → `members(role, brandIds)`. Sign-up → onboarding creates a workspace, the first brand and niche.
  Invites join the inviter's workspace with the given role/brands. A seeded demo workspace ("MDN Studio") holds the seed data.
- **Brand scope**: the selected brand (BrandContext, persisted in localStorage) is passed to every query; the server
  verifies membership and brand access (members with `brandIds = null` see all brands).
- **Roles**: admin (everything), producer (Trending, stages 1–3 & 7, Library), editor (stages 4–6, Library),
  client (assigned brands only, Approvals at stage 6, read-only elsewhere). Enforced server-side, mirrored in UI.
- **Trending**: background job in-process; progress persisted in `trend_runs` and polled by the client.
  Live web search = Google News RSS (multiple queries built from brand + niche) + Firecrawl when connected;
  LLM (built-in Manus AI by default, user keys from Settings → Integrations when connected) selects 30 non-duplicate topics
  citing only fetched URLs, then fact-checks them (Verified / Needs check).
- **Pipeline**: shared stage definitions in `shared/stages.ts` (fields + required-to-done validation) used by both server and UI.
  Kanban adapted from 21st.dev (uvain/kanban-board) with forward-move validation and click-to-open.
- **Library**: nested folders, raw-body upload endpoint `/api/files/upload` with XHR progress, client-side image compression,
  allowlisted types; pipeline uploads auto-file into Brand → Week of [date] → Reel → Stage.
- **Email**: no customer-email channel exists on the platform; reset and invite links are shown in-app (copy button).
- **Live updates**: react-query invalidation after mutations plus short polling intervals on dashboard/pipeline/approvals.

## Project structure
- `drizzle/schema.ts` — all tables; `server/seed.ts` — versioned one-time seed.
- `server/auth.ts` — hashing, sessions; `server/access.ts` — workspace/brand/role guards; `server/activity.ts`.
- `server/routers/*.ts` — feature routers; `server/services/trends.ts`, `providers.ts`, `library.ts`.
- `server/upload.ts` — upload HTTP route. `shared/stages.ts`, `shared/roles.ts`.
- `client/src/pages/*` — Landing, auth pages, Onboarding, Dashboard, Trending, Pipeline, Library, Brands, Team, Approvals, Settings, Profile.
- `client/src/components/app/*` — AppLayout (sidebar, brand switcher), ReelSheet, Uploader, FilePreview, Kanban, EmptyState.

## Design
Candidate styles: (a) "Broadcast control room" dark UI with signal-orange accent (0.07); (b) Swiss editorial monochrome (0.05); (c) neon glassmorphism (0.04). Chosen: **(a)**.

- **Design Movement**: Broadcast control-room / production-studio software (think vision mixers, tally lights).
- **Core Principles**: dense but calm information; one hot accent used only for "live"/primary actions; time is the organising axis (Mon→Sun); every surface shows state.
- **Color Philosophy**: near-black graphite (#0B0C0E) surfaces in layered steps, cool grey text, and a single "tally" orange (#FF5B2E) that signals *on-air / act now*. Status colours are muted so the accent stays special.
- **Layout Paradigm**: left rail + content with a horizontal week timeline as spine; landing uses an asymmetric split hero and a horizontal 7-day track rather than centred card grids.
- **Signature Elements**: tally dot (pulsing orange dot for "today"), day-strip chips (MON…SUN monospace labels), thin hairline dividers with step counters "18 / 49".
- **Interaction Philosophy**: every action gives immediate feedback — spinner in button, then toast; drag rejects bounce back with a reason.
- **Animation**: 150–250ms ease-out fades/translates; framer-motion springs for kanban; the landing pipeline animates a progress pulse across 7 days on loop; respects reduced motion.
- **Typography System**: Plus Jakarta Sans 400–800 for everything; headings tight tracking (-0.02em), 800 weight for display; tabular numerals; day labels in uppercase 11px tracking-widest.
- **Brand Essence**: An AI production studio that turns what's trending into a week of Reels for creators and agencies — rhythmic, sharp, dependable.
- **Brand Voice**: direct, production-floor confident. "Seven days. Seven Reels. Zero guesswork." / "Wednesday: Voice & Avatar is on air."
- **Wordmark & Logo**: supplied B-mark (white disc, black slashed B) + "ContentBrisk" wordmark in 800 weight with a small orange "Beta" tally tag.
- **Signature Brand Color**: Tally Orange #FF5B2E.
