# CLAUDE.md — Inspire Vision Platform Context

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
No CLAUDE.md existed in this repo before this file. It was created
2026-07-09 during the Phase 4 Mentorship module build, scoped to what's
actually known and built so far — not a full governance document like
inspire-academic's CLAUDE.md. Extend it as more of the platform is
built out, rather than treating this as complete.

Refreshed 2026-07-25: the Mentorship module went from mostly stub pages
to fully built out between 2026-07-09 and 2026-07-23 (see git log). The
file structure and status notes below now reflect that. For the
detailed, finding-by-finding assessment of what's real vs. what still
has gaps, see `docs/mentorship/FOUNDER-E2E-ROUND-TRIP-REPORT.md` — this
file only tracks the high-level shape of the repo.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

## THIS REPOSITORY

**Repo:** inspire-vision (github.com/inspire-academic/inspire-vision)
**Local path:** C:\Deploy_Inspire_Vision
**Deployed via:** Netlify — `main` = production, `staging` = preview
**Sibling repo:** inspire-academic (C:\Deploy_Inspire_Academic) — the
Academic cardinal's own repo. Shares the same Supabase project
(`ygtsrdwoikqnrbexjrtl`) but each repo owns its own schema namespace
(Academic uses `public.*`, Vision uses `vision.*`, `mentorship.*`, etc.).

## THE FOUR CARDINALS

This site (inspirevision.org) hosts three of the four Inspire Vision
cardinals as in-repo modules (Academic has graduated to its own
domain/repo, inspireacademic.org):

| Cardinal | Status here |
|---|---|
| Inspire Academic™ | Own repo/domain — `academic.html` here just links out |
| Mentorship & Formation™ | **This build** — `mentorship/` module, fully built out as of 2026-07-25 (no stub pages remain — public site, onboarding, student dashboard, mentor-portal, and admin are all real and wired to live Supabase). See `docs/mentorship/FOUNDER-E2E-ROUND-TRIP-REPORT.md` for known gaps and open decisions. |
| Health & Wellbeing™ | Not yet built — homepage links to `coming-soon.html` |
| Faith & Spiritual Formation™ | Partially built — `pages/inspire-faith.html`, `admin/faith-admin.html` exist; homepage nav/footer still link to `coming-soon.html` |

## THE LIVING LANGUAGE PROJECT (added 2026-09-08)

A fifth, non-cardinal initiative — Krobo-first language preservation and
learning, campaign name **100 Voices of Krobo**. Lives at
`living-language/`, own visual identity (deep heritage green / warm gold
/ parchment / terracotta — see `living-language/css/living-language.css`
header comment), linked from the main nav/footer as "Living Language"
rather than folded into the Our Pillars cardinal dropdown. Landing page,
100 Voices gallery, Family Voices concept page, the full Preserve a
Voice 12-step intake, and an admin/corpus review prototype are all real
and interactive; recording/audio upload and the Join the Movement form
are placeholders. No new Supabase schema yet — Preserve a Voice
submissions persist to `localStorage` via `living-language/js/store.js`,
deliberately kept swappable for a real `living_language.*` schema later.

**2026-09-08 — Learn Klo added**, the project's next stage per a
dedicated handoff brief: a full lesson system at `living-language/learn/`
(dashboard + one generic lesson player driving 5 reusable lesson types),
superseding the original single sample lesson. Real, working UI/engine/
progress-tracking throughout; actual Krobo vocabulary content is almost
entirely NOT collected yet (only the alphabet's letter shapes and the
one previously-verified founding phrase are real) — every other lesson
honestly shows a "being prepared" state rather than inventing words.
See `living-language/learn/CONTENT-GAP-REPORT.md` for exactly what the
human team needs to supply next.

See `living-language/README.md` for the full architecture, content
model, and — importantly — a documented language-verification mistake
made and corrected during the first build (an invented Krobo phrase was
used as lesson content and had to be replaced): read that section
before adding any new Krobo-language content anywhere in this module.

## DESIGN-SYSTEM COLOUR — resolved 2026-07-09

`assets/css/tokens.css` is this platform's single source of truth for
colour tokens and assigns Mentorship its cardinal colour:
`--clr-mentorship: #B85C1A` (terracotta/ochre), with
`--clr-mentorship-mid: #D97706` as the bright/active variant.

The Mentorship dashboard (`mentorship/dashboard/index.html`) was
originally supplied with its own internal navy/gold palette
(`#0d1b2a` / `#c9a84c`) — matching Academic's site-wide brand, not
Vision's per-cardinal colour assignment. **Eric's call: use the
canonical tokens.css scheme, not the dashboard's original colours.**
The dashboard's own `:root` block now extends `var(--clr-mentorship)` /
`var(--clr-navy)` etc. directly (with literal-value fallbacks in case
tokens.css fails to load), and `mentorship/css/mentorship.css`'s
`--mentorship-gold` / `--mentorship-navy` / `--mentorship-accent`
aliases do the same. All 29 stub pages' inline colours were updated to
match. If you're building new Mentorship UI, use `var(--clr-mentorship)`
(or the `--mentorship-*` aliases) — don't reintroduce the old gold.

**2026-11-30 — mentees choose their own colour theme.** The topbar's
old moon/sun toggle is now a theme picker (`mentorship/js/theme.js`,
loaded first in `<head>` on every dashboard/mentor-portal page):
Warm Clay (the default everyone lands on), Lavender Dusk, Sunrise
Teal, and Midnight (the original warm-black). The choice is saved per
device in localStorage `iv-palette`. Theme colours live in
`mentorship.css`'s "COLOUR THEMES" block. The light themes repaint the
sidebar, topbar and hero too; Midnight is just the `:root` dark values.
In the light themes `var(--gold)` is the theme's main colour, so it can
be purple or teal. When building Mentorship UI, use the tokens
(`var(--text)`, `var(--text-muted)`, `var(--card-bg2)`, `var(--border)`,
`var(--gold)`, or `color-mix(in srgb, var(--gold) N%, transparent)` for
tints). Don't hard-code `#F5F1EA`, `rgba(245,241,234,…)` or
`rgba(184,92,26,…)`, because they disappear or clash in the light
themes. To change the default, edit `DEFAULT_THEME` in theme.js.

**2026-12-01 — Skills & Character Passport.** `dashboard/passport.html`
(the sidebar's old "Achievements" link now points here as "My Passport")
plus a "Passport" tab on `mentor-portal/mentee-detail.html`. Shared logic
is in `mentorship/js/passport.js` (also loaded by tests). Completed goals
and mentor-reviewed Vocation stages are derived at read time, never
copied. Mentee-added entries live in `mentorship.passport_entries`
(`supabase/mentorship_schema_v25_skills_passport.sql`): a mentee can only
write `pending` rows and can't touch a confirmed one; only the mentee's
active mentor confirms or sends back, via the `review_passport_entry()`
RPC. There is deliberately no mentor UPDATE policy. The pages and the
weekly mentor email skip the table quietly if v25 hasn't been run.
"Download my Passport" is the browser's print-to-PDF of confirmed entries.
The Passport tab also drafts a mentor reference letter from confirmed entries (`draftReferenceLetter()` in passport.js): [square-bracket] prompts must be replaced before download; nothing is stored or sent. Not built yet: a parent view.

## CURRENT FILE STRUCTURE — Mentorship module

As of 2026-07-25, every page below is real and wired to live Supabase —
none of them are the generic coming-soon stub template anymore. (The
"stub" annotations below are gone deliberately; if you're looking for
a snapshot of what was still a stub and when, `git log` on the
individual file or the Founder E2E report's superseded "Journey
Coverage" tables have that history.)

```
mentorship/
├── index.html              ← public landing
├── login.html                ← shared sign-in, redirectForRole() branches on role/status
├── join.html                   ← mentee signup (auth.signUp)
├── mentors.html                  ← mentor application (mentor_status: pending_review)
├── parents.html                    ← parent/guardian info
├── journey.html                      ← mentee journey (auth-gated — see open decisions)
├── philosophy.html                     ← why mentorship matters
├── stories.html                          ← testimonies (auth-gated — see open decisions)
├── resources.html                          ← public resources (auth-gated — see open decisions)
│
├── onboarding/
│   ├── welcome.html
│   ├── know-me.html
│   ├── strengths.html
│   ├── life-wheel.html
│   └── goals.html          ← last step, real insert into mentorship.goals
│
├── dashboard/
│   ├── index.html            ← THE MAIN DASHBOARD
│   ├── goals.html
│   ├── check-in.html
│   ├── journal.html
│   ├── mentor.html
│   ├── prayer-support.html
│   └── growth-compass.html
│
├── mentor-portal/
│   ├── index.html
│   ├── mentees.html
│   ├── mentee-detail.html   ← mentor-side view into a mentee's progress (the round-trip)
│   ├── sessions.html          ← create/edit mentorship.sessions rows
│   ├── session-notes.html       ← re-verifies the assignment exists before allowing a note
│   └── resources.html
│
├── admin/
│   ├── index.html
│   ├── mentees.html
│   ├── mentors.html            ← approval queue, requireAdmin() server-gated
│   ├── matching.html             ← assign/end pairings, sources approval from mentor_applications
│   ├── safeguarding.html           ← in-app queue for help_requests
│   └── reports.html
│
└── css/
    └── mentorship.css       ← module + dashboard-shell styles (incl. light/dark theme)
```

Supabase schema lives in `supabase/mentorship_schema*.sql` (v1 through
v10 as of 2026-08-08 — v4 added the mentor↔student round trip, v5 added
the `mentor_applications` table as the non-spoofable source of truth for
mentor approval status, v10 added `mentorship.messages` — see note
below). Netlify Functions in `netlify/functions/`:
`admin-mentors.js`, `admin-matching.js`, `admin-reports.js`,
`admin-help-requests.js`, `notify-help-request.js`,
`notify-mentor-message.js` — all but the two `notify-*.js` functions are
`requireAdmin()`-gated (the `notify-*` ones instead verify the caller's
own Supabase session and re-derive identity/authorization server-side,
never trusting the request body — see each file's own comments).

**2026-08-08 — mentor→mentee nudge messages added.** Eric asked for
mentors to be able to proactively message an assigned mentee (e.g.
checking in on a reading goal, offering help) from
`mentor-portal/mentee-detail.html`'s new "Send a Nudge" tab. Backed by
`mentorship.messages` (`mentorship_schema_v10_messages.sql`) — same
assignment-gated RLS pattern as `session_notes`/`sessions`. On send,
`notify-mentor-message.js` emails the mentee via the existing Resend
account. **No SMS yet** — deliberately deferred: there's no phone-number
field anywhere in the mentorship schema/signup flow and no SMS provider
wired into this repo. If SMS is picked up later, it needs (1) a phone
column + a collection UI (there is none today) and (2) a provider
decision (Twilio, etc.) with new env vars. Mentee-side, messages surface
in `dashboard/mentor.html`'s new "Messages from Your Mentor" feed (which
also marks them read via the `mark_message_read()` RPC) and via the
dashboard's notification bell, which was previously a permanently-empty
hardcoded placeholder and is now wired to real unread-message data.

Image assets live at root level (not under `mentorship/`), per the
same pattern the rest of this repo uses:

```
assets/images/mentorship/
├── hero/          ← hero banners (empty, .gitkeep — no real photography yet)
├── portraits/      ← mentor photos (empty, .gitkeep)
├── sections/        ← section images (empty, .gitkeep)
└── icons/             ← icon.svg (brand mark, added 2026-07-25 for manifest.json)
```

## TENANTS — externally-branded sub-products

`Tenants/` (added 2026-09-09) holds products built *for* an external
organisation and hosted *on* Inspire Vision infrastructure — distinct
from the four cardinals above, which are Inspire's own brands. Each
tenant is self-contained: its own static assets, its own
`schema_name` in Supabase (not `vision.*`), its own Netlify Functions,
reachable at `/partners/<tenant-key>` (path-based, not a subdomain —
see the tenant's own build brief for why). Do not let a tenant's
business logic leak into the global Inspire shell (`assets/nav.js`,
`assets/css/tokens.css`, etc.) — the whole point is that a tenant can
later move to its own domain with no rebuild.

### lords-consult — "Idea to Impact" diagnostic

Built from a supplied CC pack (`Lords_Consult_Idea_to_Impact_CC_Pack.zip`,
not committed — its `BUILD-BRIEF.md` is the source of truth for the
full multi-phase product vision; ask Eric if you need the original zip).
Live at `/partners/lords-consult` → `Tenants/lords-consult/index.html`
(redirect in `netlify.toml`). Tenant key throughout schema/functions is
`lords_consult`/`lords-consult` even though the public URL segment says
"partners".

**As of 2026-09-09, Phase 0 + Phase 1 only** (the brief's own section 17
"immediate implementation sequence" goes much further — payment,
booking, adviser CRM, a 13-domain paid diagnostic, formation/banking
workspace — all deliberately deferred, see below):

- `Tenants/lords-consult/index.html` / `styles.css` / `script.js` — the
  landing page, kept visually faithful to the supplied
  `landing-reference.png` concept image (not committed — QA reference
  only). Assets in `Tenants/lords-consult/assets/` (logo + concept
  photography; the large reference PNG was deliberately not shipped to
  production).
- The 12-question diagnostic now does real Structure Fit × Venture
  Readiness scoring (`SCORING` table + `scoreDiagnostic()` in
  `script.js`) instead of the supplied prototype's fake "answers are
  ready for the scoring engine" placeholder screen. Produces one of 5
  result families (commercial business / social enterprise-CIC /
  charity-CIO / pilot-first / specialist review) with a confidence band,
  3 next steps, and a route to the contact-capture form — matching
  BUILD-BRIEF.md sections 6–7. The scoring weights are a reasonable
  first pass, not a validated instrument — expect Eric/Lords Consult to
  want to tune them once real responses come in.
- Every completed diagnostic persists to `lords_consult.diagnostic_sessions`
  and every submitted contact form to `lords_consult.leads`
  (`supabase/lords_consult_schema.sql`) via the same **client-inserts-
  directly-with-anon-key-then-notify** pattern as
  `pages/pink-powerful-registration.html` — not a Netlify Function doing
  the write. This was a deliberate choice to match the existing
  public-form convention in this repo rather than invent a new one; RLS
  is public-INSERT / authenticated-SELECT only, same shape as
  `vision_schema.sql`, not the heavier assignment-gated pattern from
  `mentorship_schema*.sql` (there's no visitor account/session here to
  scope anything to).
- **2026-09-09 — a brand-new schema needs two things beyond
  `CREATE SCHEMA`/RLS policies, or every request 404s/403s from the
  browser even though the SQL ran clean.** `lords_consult_schema.sql`
  alone left the live form failing with "we could not save your
  details" for two stacked reasons, each its own error once fixed one
  at a time: (1) the schema wasn't in Project Settings -> Data API ->
  Exposed schemas — PostgREST doesn't serve a schema over REST just
  because it exists (`vision`/`mentorship` already had this done,
  which is why they never hit it); (2) even once exposed, `anon`/
  `authenticated` had no Postgres-level `GRANT USAGE` on the schema —
  RLS policies only gate *rows*, they don't substitute for the schema/
  table GRANT PostgREST checks first. Fixed by exposing the schema in
  the dashboard, then running `supabase/lords_consult_schema_v2_fix_grants.sql`
  (same shape as `mentorship_schema_v3_fix_grants.sql`, which hit the
  service_role version of this exact gotcha). Any future new schema in
  this repo needs both steps, not just the grants file.
- `netlify/functions/notify-lords-consult-lead.js` emails the organiser
  when a lead is captured (mirrors `notify-pink-powerful.js`). Both env
  vars are configured in Netlify: `RESEND_API_KEY` (shared, reused from
  the other notify functions) and `LORDS_CONSULT_NOTIFY_EMAIL` (set to
  `office@lordsconsult.com,admin@inspireacademic.org`).

- **2026-09-18 — V2 experience + methodology upgrade.** The page now
  frames the diagnostic as the front door into PURPOSE → IDEA →
  STRUCTURE → SYSTEM → SCALE (Business/CIC/Charity is one decision
  inside STRUCTURE): four benefit pillars (Clarity / Confidence /
  Direction / Impact, 2×2 on mobile), a "From Idea to Scale" section,
  one SVG line-icon sprite in `index.html`, and a stage indicator on the
  result screen. `script.js` is now UI only; quiz data lives in
  `diagnostic-config.js` and pure scoring/result-model logic in
  `diagnostic-engine.js` (`buildResultModel()` returns route, stage,
  readiness, strengths, risks, recommendedNextStep, recommendedService,
  consultationCTA). Scoring is unchanged — verified identical to the
  pre-refactor code over 300k answer combinations. **Stage is inferred
  from the readiness axis only**, and `already_operating` maps to SYSTEM
  because nothing in the 12 questions can distinguish SYSTEM from SCALE
  yet (see the comment in `diagnostic-config.js`). `stage` is
  deliberately NOT written to `diagnostic_sessions`/`leads` — those
  tables have fixed columns, so adding it needs a migration first or the
  insert (and lead capture) breaks. `recommendedService` values are
  working titles, not shown to visitors. The placeholder testimonial was
  replaced with a "What you can expect" assurance panel — don't
  reintroduce a testimonial until a real, approved one exists.

**Deliberately NOT built yet** (all still just described in
BUILD-BRIEF.md): payment/booking (no Stripe/GoCardless or Cal.com/
Calendly integration exists anywhere in this repo), the adviser/CRM
dashboard (leads currently have to be queried directly in Supabase),
the 13-domain paid diagnostic, the formation and banking-readiness
workspaces, analytics/funnel events, and migration tooling to a
Lords-Consult-owned domain. The privacy/consent copy in the contact
form is interim, honest wording, not legally-reviewed copy — replace it
before treating this as a real production launch (BUILD-BRIEF.md
section 13 flags the same thing).

## SHARED INFRASTRUCTURE (pre-existing, not part of this build)

- `assets/css/tokens.css` — design tokens, single source of truth (see conflict note above)
- `assets/styles.css` — legacy-name → token-name compatibility bridge. There is
  no `assets/css/global.css` yet — new pages should link `tokens.css` +
  `styles.css` until one exists.
- `assets/supabase.js` — shared Supabase client. Loads the client async onto
  `window.inspireDB`; use `await getDB()` to get it, not a synchronous
  `createClient()` call (different pattern from inspire-academic's
  `assets/js/supabase.js`, which is synchronous — don't mix the two up
  if you're used to the Academic repo's convention).
- `assets/nav.js` — shared marketing-site nav renderer (used by public pages
  like `index.html`; the dashboard has its own separate sidebar, not this).
- `supabase/vision_schema.sql` — defines `vision.subscribers`,
  `vision.registrations`, `vision.partners`. `mentorship.*` is a
  separate, now fully-populated schema (`supabase/mentorship_schema*.sql`,
  v1-v5) — 8 RLS-enabled tables, all live-wired, no hardcoded/TODO data
  left in the module.
- `manifest.json` exists at repo root (added 2026-07-25), referencing
  `assets/images/mentorship/icons/icon.svg` as a scalable brand-mark
  icon — no raster PNG icon set exists yet (unlike inspire-academic's
  `/icons/icon-192.png` + `icon-512.png` pattern), so add one if a
  raster fallback is ever needed for a platform that doesn't support
  SVG manifest icons.

## BRANCHING

Same as inspire-academic: `staging` → preview, `main` → production
(`inspirevision.org`). Land everything on `staging` first.
