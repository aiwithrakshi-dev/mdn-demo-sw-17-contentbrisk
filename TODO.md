# ContentBrisk Beta — TODO

## 1. Database schema + seed
- [x] Tables: users, workspaces, members (role admin|producer|editor|client, brand_ids), invites (email, role, brand_ids, token, status pending|accepted|expired), clients (company, contact, brand_ids), brands (name, logo, colors, fonts, language, platforms, audience, tone, description, profile_complete %), niches (brand_id, name, instructions), trend_runs (brand_id, niche_id, status, progress, created_at), topics (run_id, title, why_trending, hook, sources[], fact_check, score, status new|picked|backlog), batches (brand_id, week_start), reels (batch_id, topic_id, title, current_stage 1–7, assignee_ids, status on_track|overdue|changes_requested|approved|scheduled), reel_stage_data (reel_id, stage, fields JSON, done, done_by, done_at), folders (brand_id, parent_id, name), files (folder_id, reel_id, stage, name, type, size, url), approvals (reel_id, reviewer_id, decision, comment), schedules (reel_id, date, platforms[]), activity_log (user_id, action, entity, created_at), password resets, integrations, comments.
- [x] Seed brands "AI with Rakshith – Kannada", "AI with Rakshith – Global", "AI with Panchami", "MDN Creatives", each with 1–2 AI niches; one batch for "AI with Rakshith – Kannada" with 7 Reels spread across stages; demo users for each role.

## 2. Landing + Auth + Onboarding
- [x] Landing "/": hero "ContentBrisk: your AI content studio. From trending topic to published Reel in 7 days." with Get Started (→ Sign up) and Log in; How it works (animated 7-day pipeline Mon Research → Sun Schedule); Features (Trending, Pipeline, Library, Brands, Clients & Team); Who it's for (creators, agencies, brands); final CTA; footer. Logged-in visitor sees "Go to Dashboard".
- [x] Sign up (name, email, password, confirm) with inline validation.
- [x] Log in with show-password toggle, remember me, clear error messages (Google login only if available — not available on this platform without credentials).
- [x] Forgot password → reset link (shown in-app since no email channel) → Reset password page → success → Log in.
- [x] Logout and Profile page (name, avatar, change password).
- [x] Route protection: public = Landing, Login, Sign up, Forgot/Reset, Invite accept; everything else redirects to Login then returns to the wanted page.
- [x] First-login onboarding wizard: create first brand → add a niche → Dashboard.

## 3. Layout, sidebar, brand switcher, Brands
- [x] Sidebar: Dashboard · Trending · Pipeline · Library · Brands · Clients & Team · Settings, profile menu at bottom; brand switcher at top; all data filtered by selected brand; menu items shown/hidden by role.
- [x] Brand cards: logo, name, niche count, active Reels.
- [x] Create/Edit sheet: name, logo upload, color pickers, fonts, language (Kannada / English / Hindi), platforms (Instagram, YouTube, Facebook, LinkedIn, X), audience, tone, description.
- [x] Niches per brand with saved AI instructions (add, edit, delete).
- [x] Profile completion % shown; Trending blocked until 100% with a "Complete profile" button.

## 4. Pipeline
- [x] 7 stages (Research Mon / Script Tue / Voice & Avatar Wed / Demo Footage Thu / Rough Cut Fri / Captions & Approval Sat / Schedule & Review Sun) with required fields to mark Done per spec table.
- [x] Week Board kanban: 7 columns, drag and drop; forward only when required fields are done; cards show title, assignee avatar, due day, status badge (On track / Overdue / Changes requested / Approved / Scheduled), progress (4/7).
- [x] Batch header: week switcher, batch progress ("18 / 49 steps"), today's highlighted stage ("Wednesday: Voice & Avatar"), New Batch button.
- [x] Reel detail sheet: tab per stage with fields, assignee picker, comments, activity history.
- [x] "Request changes" → back to stage 5 with comment + status Changes requested; "Approve" → stage 7.
- [x] Overdue = stage not done by its day.
- [x] Stage 7: date + platforms (one Reel per day per platform); log comment questions → "Send to Trending backlog".
- [x] Every upload auto-saves to Library at Brand → Week of [date] → Reel → Stage.

## 5. Trending
- [x] Select brand + niche → Find Trends → confirm dialog → AI research with live web search + built-in AI guided by brand profile and niche instructions.
- [x] Live progress panel: Searching sources → Finding topics → Fact-checking → Done.
- [x] 30 topics: title, why trending, hook, real source URLs, fact-check badge (Verified / Needs check), trend score; sort and filter by score and status.
- [x] Pick exactly 7 (counter "3 / 7"); "Send 7 to Pipeline" creates this week's batch with 7 Reels + research attached; other 23 → Backlog tab; backlog topics can be sent to pipeline later.
- [x] New runs don't repeat existing topics; run history.
- [x] Settings → Integrations: OpenAI, Anthropic, Gemini, OpenRouter, Apify, Firecrawl keys or MCP server URL; masked; Test connection; connected/not connected badge; built-in AI fallback.

## 6. Library
- [x] Nested folders any depth: create, rename, move, delete; breadcrumbs; grid/list toggle; search.
- [x] Multi-file upload with per-file progress; compress images before upload; allow only image, video, audio, PDF, doc, text; block executables.
- [x] Previews: image viewer, video player, audio player, text/script viewer.
- [x] Filter by brand, type and Reel; each file shows linked Reel and stage with link back to the Reel.

## 7. Clients & Team
- [x] Roles & permissions as specified (admin / producer / editor / client reviewer with Approvals view).
- [x] Invite: email + role + brands → invite link (copy button); Pending / Accepted / Expired; Resend and Revoke.
- [x] Invite-accept page works for new users (sign up) and existing users (log in) and applies role + brands.
- [x] Clients tab: company, contact, assigned brands, Reels awaiting their approval.
- [x] Team tab: members, roles, edit role, remove member.

## 8. Dashboard + Profile + Settings
- [x] Greeting with user's name, today's day and today's pipeline stage.
- [x] Stat cards: Reels this week, steps done (x/49), awaiting approval, overdue, backlog topics.
- [x] "My tasks today" filtered by role; click opens that Reel's sheet.
- [x] Batch progress chart across 7 stages, recent activity feed, latest trends.
- [x] Quick actions: Find Trends, New Batch, Upload File, Invite Member.

## Cross-cutting
- [x] Every button: loading state → success/error toast; create/edit in sheets/dialogs; destructive actions confirm; every list has empty state with action; Plus Jakarta Sans dark theme, one accent, responsive.

## QA evidence
- API suites (/home/ubuntu/qa smoke, flow, rest) and a Playwright browser E2E (signup → onboarding → Trending lock → logout → forgot/reset → login; live Trending 30 topics → pick 7 → batch; kanban blocked move; upload auto-filed to Library; client (mobile) request changes → fix → editor checklist → approve → schedule with conflict check; Library drill-down; Dashboard live numbers) all pass. Desktop + mobile crawl of every page per role: no console errors, no horizontal overflow.
- Limits: 21st.dev free quota allowed one component (Kanban); remaining UI uses shadcn/ui. No outbound email, so reset/invite links are shown in-app. Google login not available.
