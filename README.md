# My Life Planner 🎈

A colourful, intelligent personal life companion: calendar, tasks, reminders, health & habit
tracking, a money tracker, photo memories, goals, and a **Daily Auto Diary** that writes itself from what you
actually record — with a voice/text AI assistant on every screen. Built on **Microsoft Azure**.

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, shadcn-style primitives, Framer Motion, TanStack Query, Zustand, React Hook Form + Zod, Lucide |
| API | Azure Functions (Node 22, programming model v4, TypeScript) |
| Database | Azure Database for PostgreSQL Flexible Server (row-level security) |
| Files | Azure Blob Storage (private container, short-lived SAS) |
| AI | Azure OpenAI (intent extraction, Plan My Day, diary summaries) · Azure AI Speech |
| Auth | Microsoft Entra External ID (MSAL) |
| Background | Timer-triggered Functions + Azure Storage Queues |
| Ops | Bicep, GitHub Actions (OIDC), Application Insights, Key Vault, managed identity |

See **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for the design and **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** to deploy to Azure.

## Repository layout

```
life-planner/
  packages/shared   Zod contracts, types, DST-safe recurrence, habit streaks, day planner
  apps/api          Azure Functions app (src/core, src/modules/*, src/assistant, src/jobs, migrations/)
  apps/web          React SPA (src/app shell, src/features/*, src/themes, src/components)
  infra             Bicep (main.bicep + dev/prod parameters)
  scripts           local PostgreSQL runner
  docs              architecture, deployment, SQL helpers
```

## Run locally (Windows, macOS, Linux — no Docker or admin rights needed)

Prerequisites: **Node.js 22+**. Everything else installs as npm dev dependencies: a real PostgreSQL
binary (`embedded-postgres`), Azurite (Azure Storage emulator) and Azure Functions Core Tools.

```powershell
cd life-planner
npm install
```
npm 11+ may hold back install scripts; approve the ones the stack needs:
```powershell
npm install-scripts approve azure-functions-core-tools esbuild @embedded-postgres/windows-x64
```
```powershell
npm rebuild azure-functions-core-tools esbuild @embedded-postgres/windows-x64
```

Create `apps/api/local.settings.json` from `apps/api/local.settings.example.json` and put two
random 48-character strings in `DEV_AUTH_SECRET` and `ASSISTANT_ACTION_SECRET`.

Then, in four terminals:

```powershell
npm run dev:db        # PostgreSQL on :5433 (data in .pgdata/)
```
```powershell
npm run dev:storage   # Azurite blob/queue emulator
```
```powershell
$env:MIGRATION_DATABASE_URL="postgres://postgres:postgres_local@localhost:5433/lifeplanner"; $env:APP_DB_ROLE="lifeplanner_app"; npm run db:migrate; npm run dev:api
```
```powershell
npm run dev:web       # http://localhost:5173
```

Local mode uses a **development sign-in** (name + email). It is refused by the API when
`APP_ENV=production`. Without Azure OpenAI / Speech credentials the app still works and says so:
the assistant uses a deterministic rule parser, summaries use a factual template, and voice uses
the browser's speech recognition where available. Add `AZURE_OPENAI_*` / `AZURE_SPEECH_*` to
`local.settings.json` to use the Azure services locally.

## Tests

| Suite | Command | Covers |
|---|---|---|
| Shared unit | `npm test --workspace packages/shared` | DST-safe recurrence, timezone day ranges, streaks, planner, schemas |
| Assistant parser | `npx vitest run test/rules.test.ts --root apps/api` | every example command, clarifying questions |
| API integration | `$env:API_URL="http://localhost:7071/api"; npx vitest run test/integration.test.ts --root apps/api` | live HTTP: auth, events + conflicts, recurring reminders, water/sleep, habits, photo upload + content validation, diary + corrections + regeneration, historical diary, assistant confirm/replay/duplicates, Plan My Day, money (tags, budgets, bills, summary, CSV, assistant), **user isolation** incl. cross-user tag ids, server-side reminder firing |
| Web components | `npm test --workspace apps/web` | themes, UI primitives, API client, date helpers |
| End-to-end | `npm run test:e2e` (backend running) | sign in → dashboard, task persistence, water → diary, assistant reminder, theme persistence, isolation, mobile layout |

CI (`.github/workflows/life-planner.yml`) runs all of these against PostgreSQL 17 + Azurite + the
Functions host on every PR.

## Key behaviours

- **Help & support** (sidebar → Help & support): people write to the team and read replies in the app, with
  a notification for each reply. The team answers at `/support/team`, open only to the accounts in
  `SUPPORT_OPERATOR_IDS`; when that is empty the page shows the support email instead. Locally, sign in as
  `support@example.test` to be the team.
- **Admin view** (`/admin`, only for the accounts in `ADMIN_USER_IDS`): users, plans and expiry, payments,
  WhatsApp opt-ins, AI use and problems to fix. Read-only, never shows planner content, and records who opened
  whose page. Locally, sign in as `admin@example.test`.
- **Five sections, kept simple on purpose.** *Today* (to-dos, schedule, check-ins, money),
  *Plan* (calendar, tasks with their reminders, goals), *Track* (habits and one-tap check-ins),
  *Money* and *Journal* (diary, photos, Year in Review). Settings holds themes and preferences.
  The app only asks for data you'll act on or want to remember:
  - no streak counters or completion percentages — habits show this week, Monday to Sunday, as
    dots, with a gentle "Back at it today?" after a miss; tap a habit's name (or its calendar) for
    the whole month, where past days can be ticked too;
  - Track opens with five hands-on cards: pour a glass into the glass, breathe along with a
    4-in/6-out flower (the minutes count as meditation), drag the moon to last night's hours
    (a week's pattern appears underneath), tap the plate when you eat (within 45 minutes of
    your usual time is "on time"), and walk the trail to your daily movement goal. It all feeds
    the diary's one-line summary. The water goal follows your weight (≈35 ml/kg) until you set
    your own, and is counted in glasses of the size you pick (150–500 ml);
  - mood is one tap;
  - a task is a title, an optional time, an optional "must do today" star (at most 3) and an
    optional "remind me"; tasks due today stand out with a blue edge and a bold "Today", as
    overdue ones do in red; a goal is a title, a why, small steps (add several at once, one per
    line; the first is the next step) and an optional note from future me;
  - **Saved to try** (Plan → Saved to try): paste or share a link (an Instagram reel, a YouTube
    video, a blog post…) or write an idea, add your own note ("try this on Monday evening") and
    tags. The day and time are read from the note, and the link gets a title and thumbnail (YouTube
    via oEmbed, other sites via their preview tags; fetched server-side, never from private
    addresses). "Add to tasks" puts it on its day (with a slot if you gave a time); finishing the
    task marks it tried. Plan My Day offers ideas that fit the day ("From your saved list"), Today
    shows what you saved for today, and the assistant saves links ("save https://… try Saturday
    #recipe") and answers "what did I save to try?". On Android, installing the planner from Chrome
    adds it to the Share menu (web app manifest share target); on iPhone, copy the link and paste;
  - Plan is drawn, not listed: the calendar opens with a **week skyline** (each day is a building
    as tall as its booked hours, one lit window per event, all-day plans as roof flags; tap one to
    open the day); the top must-do is **today's frog** in a big card at the top of Tasks, and every
    task finished today plants a flower in the **done-today garden**, which starts fresh each
    morning; each goal is a **mountain trail**, with a flag for every step done and a climber at
    the next one. The climber reaches the summit only when you mark the goal achieved, and that
    opens the **note from future me** like a letter;
  - **Today** follows the real clock:
    - the banner is a **live sky** (dawn, day, dusk, night) with the sun or moon on an arc at
      the current time;
    - the schedule has a **train line**: timed plans are stations, the train sits at "now", and
      there's a countdown to the next stop;
    - to-dos start with **eat the frog first** (the top must-do as a big card), then the other
      must-dos, then everything else due today;
    - habits are **diyas** that light when done;
    - the page has **morning, day and evening views**. Mornings lead with sleep and must-dos.
      Evenings open with "How was today?": mood, what got done (real counts only) and one line
      that **Close the day** saves to your journal. `/?mode=morning|day|evening` previews a view;
  - Track → **Body & food**: height, weight (one weigh-in a day, with a small trend) and BMI
    (optional, with a note that it's a rough measure). An optional **target weight** (or a
    weight to stay around) shows as a progress bar and a dashed line on the trend, with the
    healthy range for your height (BMI 18.5–24.9) as a guide. **Small wins** picks up to four
    encouraging notes from the week's logs (kilos moved, halfway there, a steady weight,
    protein or water goals hit, regular weigh-ins), with at most one gentle nudge. Daily targets are suggested from your
    body and can each be overridden: calories (Mifflin–St Jeor × activity, −500 to lose but
    never below 1,200, +300 to gain), protein (0.8–1.4 g/kg by activity, +0.2 when losing or
    gaining), fibre (14 g per 1,000 kcal) and water (≈35 ml/kg; the same water goal and glasses
    as the Track water card). The day shows as a **thali**: the plate fills with calories and
    three katoris with protein, fibre and water (tap the water katori for a glass). Food is
    logged from **my foods**: you enter a food once with its numbers, then it's one tap into
    breakfast, lunch, dinner or snacks, with ½-serving steps. Each log keeps its own numbers, so
    editing a food never rewrites the past. If you don't know a food's numbers:
    - **Common foods**: a starter list of everyday (mostly Indian) foods in household portions,
      with numbers from published food data; each one names its source and shows about what a
      portion weighs ("1 plate ≈ 300 g", "1 tall glass ≈ 423 ml"). One tap logs it and
      copies it into your foods, where you can adjust it to your recipe.
    - **Describe it**: type "2 rotis, a bowl of dal and curd". The text is split into foods and
      amounts ("half plate", "1½ cups", "2x", "large bowl"; "4 rotis" of a "2 rotis" food is 2
      servings), and each is matched against your foods, then the starter list, with no AI and no
      cost. Only what's left is sent to Azure OpenAI for an estimate. Estimates are cached per
      person (the same text never costs twice) and capped at 30 a day. You check and can edit
      every number before anything is logged, and AI numbers stay labelled "AI estimate". Without
      Azure OpenAI configured, Describe it still matches what it can and says what needs numbers;

  - the **Focus zone** (`/focus`, or the 🎯 button on any task) runs one task with one technique:
    **Pomodoro** (25/5 × 4 with a long break, or 50/10 × 2; a bell at every switch), **Candle**
    (calm: it burns down, with one singing bowl at the start and end), **Hourglass** (one block,
    flip it again; optional soft tick), **Plant** (grows from seed to flower; stopping early wilts
    it; a week of pots for the habit) and **Sunset** (60–90 min of deep work while the sun sets,
    a gong at halfway, a bell 10 minutes before the end, then 20 minutes of rest). Sounds are
    synthesised with Web Audio, so there are no audio files. Alerts show on screen, and as system
    notifications when the tab is in the background (if allowed). The timer is computed from
    timestamps, keeps running while you use the rest of the app (a small pill shows the time
    left), and survives a reload. A session is saved once it ends, with only the focus minutes
    actually spent; the API refuses more minutes than have passed;
  - the Journal's Day view reads top to bottom: a **day thread** (a string of beads from sunrise
    to night, one bead per recorded moment, coloured by kind and placed at its time, with a "now"
    marker today; tap a bead to see or correct it, or switch to the list); the day's photos as a
    **polaroid wall**, only if there are any; then your own writing, with a gentle **prompt** for
    the entry type (shuffle or ignore it) and an **ink well** that fills as you write that day;
  - the diary timeline keeps memorable things (events, finished tasks, photos, your entries,
    goals) and sums up the rest in one line, e.g. "Spent ₹1,250 · slept well · 2 of 3 habits".

  Hidden features keep their data, and old URLs (`/calendar`, `/tasks`, `/diary`, …) redirect
  into the new sections.
- **New events fill themselves in from the title** — "Dentist tomorrow 5pm", "Mom's birthday",
  "Team standup 10am" set the type, category, all-day, repeat, date and time. It's plain keyword
  rules plus the same date/time parser the assistant uses (`packages/shared/src/eventSuggest.ts`,
  `nlp.ts`): no AI, works offline. Anything you change by hand is left alone, and "Tidy title"
  takes the date/time words out.
- **Calendar:** a swipeable day strip in Day/Week view; tap a time to add an event, or drag (with a
  mouse) to pick a range; tap a day in Month view to see its agenda (beside the grid on wide
  screens), double-click to add, and drag an event onto another day to move it (same time, with
  Undo; on touch, press and hold first; repeating events are moved from their edit dialog). Swipe
  or ←/→ to move, T for today, N for new, D/W/M/Y for views. It always opens on Month.

- **Diary is derived, never duplicated.** The timeline is computed from source records at read time
  and labelled *Auto-recorded*; journal entries are *Your entry*. Hiding or relabelling an item stores a correction, not a copy. Deleting a record
  removes it from the diary. Summaries know when they are out of date.
- **AI can't write to the database directly.** It may only pick one of a fixed set of intents.
  Parameters are validated with Zod, important actions need your confirmation via a signed one-time
  token, duplicates are flagged, and execution goes through the same services as the UI.
- **Plan My Day never moves calendar events.** It proposes time slots for tasks; nothing is saved
  until you approve, and the plan is re-validated against your calendar at save time.
- **Good morning on WhatsApp** (paid plans, Settings): one message a day at a time you pick, with a short
  quote, today's calendar, to-dos and reminders, and a link back to the planner. You connect by sending a
  one-time code from your own WhatsApp; replying STOP turns it off. Medicine reminders appear only as
  "Medicine". Setup: [docs/DEPLOYMENT.md §5a](docs/DEPLOYMENT.md).
- **Reminders run on the server** (timer Function, every minute, idempotent), so they don't depend on
  an open tab.
- **Money tracker** (`/money`). Log an expense with an amount, a description and any number of
  your own tags (name, colour, emoji; rename, archive or delete them anytime — deleting a tag keeps
  its expenses). Typing a description you've used before offers last time's tags, amount and
  payment method. On top of that:
  - monthly **budgets**, overall and per tag, with "left this month" / "over budget";
  - **bills & subscriptions** (weekly → yearly) with a reminder N days before; "Pay" logs the
    expense and rolls the due date (a bill due on the 31st stays on month-end, it never drifts);
  - an **overview** built to feel encouraging: the monthly budget is a **money jar** (spending
    takes coins out; a past month that ended with coins left glows), spending by tag is a
    **bubble map** (tap a bubble to see its expenses; a ring shows the tag's budget), and
    **small wins** appear only when a real comparison qualifies (less on a tag than by this day
    last month, inside a budget, bills paid with nothing overdue);
  - one **Tags & budgets** tab: the monthly budget, every tag with this month's spend and an
    optional budget, and a "New tag" button;
  - under "More": day by day, 6-month trend, biggest expenses, payment methods, and plain-language
    insights computed only from your own records; the projection extrapolates day-to-day
    spending and adds known bills;
  - filters (tag, untagged, payment method, dates, text), **CSV export** (formula-injection safe),
    a dashboard widget, spending in the Daily Diary and global search;
  - the assistant understands "I spent 250 on groceries via UPI", "yesterday I spent 200 on lunch
    and 300 on the cab, tag it food" (with confirmation) and "how much did I spend on food this
    month?". It only uses tags that already exist — it never creates them on its own.

  Amounts are stored in your chosen currency (picked once, changeable in Settings). Changing the
  currency relabels amounts; it does not convert them.

## Notification limitations (please read)

Reminders always fire server-side and land in the in-app 🔔 inbox. A system notification on your
device is shown **while the app is open in a browser tab** and permission is granted. With all tabs
closed, no OS pop-up appears (that would need Web Push + a service worker, listed as a follow-up).
Focus / Do Not Disturb modes and battery savers can delay or hide notifications. Don't rely on the
app as the only reminder for time-critical medication.

## Security summary

Entra-issued JWTs are validated on every request (signature, issuer, audience, scope). Row-level
security is forced on every user table. Runtime DB role has DML only. Inputs are Zod-validated, and
text is rendered as text (never HTML). Uploads are verified by decoding the image, re-encoded, and
stripped of EXIF/GPS. Photos live in a private container behind 15-minute SAS URLs. Endpoints are
rate-limited, internal errors are never exposed, all Azure access uses managed identity, and secrets
live in Key Vault. Data export (`GET /api/me/export`) and full account deletion are built in.
