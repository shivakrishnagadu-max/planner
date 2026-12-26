import { Suspense, lazy, useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight,
  Check,
  Droplets,
  Flame,
  MoonStar,
  Sparkles,
  TrainFront,
} from "lucide-react";
import { PublicShell } from "./PublicChrome";
import heroPromoHtml from "../../../public/hero-promo.html?raw";

const LandingSections = lazy(() => import("./LandingSections"));

const beads = [
  ["Sunrise", "#f59e0b"],
  ["Morning", "#f97316"],
  ["Midday", "#facc15"],
  ["Afternoon", "#2dd4bf"],
  ["Evening", "#fb7185"],
  ["Dusk", "#8b5cf6"],
  ["Night", "#312e81"],
] as const;

function DayThread() {
  return (
    <div
      className="mx-auto max-w-5xl px-4 pb-4 sm:px-6 lg:px-8"
      aria-label="Day thread from sunrise to night"
    >
      <div className="relative flex items-center justify-between">
        <span
          className="absolute left-3 right-3 top-1/2 h-0.5 -translate-y-1/2 rounded bg-gradient-to-r from-amber-400 via-teal-400 to-indigo-900"
          aria-hidden
        />
        {beads.map(([label, colour], index) => (
          <span
            key={label}
            className="relative flex flex-col items-center gap-2"
          >
            <span
              className="block rounded-full border-4 border-[#eef6ff] shadow-sm"
              style={{
                backgroundColor: colour,
                width: index === 3 ? 28 : 22,
                height: index === 3 ? 28 : 22,
              }}
              aria-hidden
            />
            <span className="hidden text-[11px] font-bold uppercase tracking-wide text-[#55627f] sm:block">
              {label}
            </span>
          </span>
        ))}
      </div>
      <p className="mt-3 text-center text-xs font-semibold text-[#55627f] sm:hidden">
        Sunrise to night, one calm thread
      </p>
    </div>
  );
}

function TodayMockup() {
  return (
    <div
      className="relative mx-auto w-full max-w-[430px]"
      aria-label="Preview of the Dayvune Today screen"
    >
      <div
        className="absolute -inset-5 rounded-[3rem] bg-gradient-to-br from-amber-300/50 via-rose-300/30 to-teal-300/40 blur-2xl"
        aria-hidden
      />
      <div className="relative overflow-hidden rounded-[2.25rem] border border-white/70 bg-white shadow-2xl">
        <div className="relative overflow-hidden bg-gradient-to-b from-[#1d2944] via-[#7c3aed] to-[#fb923c] px-5 pb-5 pt-5 text-white">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-200">
                Today
              </p>
              <p className="mt-1 font-display text-2xl font-extrabold">
                Good morning
              </p>
              <p className="mt-1 text-sm text-white/85">
                One frog, a clear train line, no guilt.
              </p>
            </div>
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
              7:10 am
            </span>
          </div>
          <svg
            viewBox="0 0 360 92"
            className="mt-3 w-full"
            role="img"
            aria-label="Sun rising on an arc over the day"
          >
            <path
              d="M18 82 Q180 -28 342 82"
              fill="none"
              stroke="rgba(255,255,255,.55)"
              strokeWidth="3"
              strokeDasharray="7 8"
              strokeLinecap="round"
            />
            <circle cx="104" cy="39" r="17" fill="#fde68a" />
            <circle cx="104" cy="39" r="27" fill="rgba(253,230,138,.25)" />
            <path
              d="M0 84 H360"
              stroke="rgba(255,255,255,.35)"
              strokeWidth="2"
            />
          </svg>
          <div className="flex justify-between text-[11px] font-bold uppercase tracking-wide text-white/75">
            <span>Sunrise</span>
            <span>Now</span>
            <span>Night</span>
          </div>
        </div>

        <div className="space-y-4 bg-[#fff3ea] p-4 sm:p-5">
          <article className="rounded-3xl border border-amber-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <span
                className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-amber-100 text-2xl"
                aria-hidden
              >
                🐸
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold uppercase tracking-wide text-[#2a67b8]">
                  Today’s frog
                </p>
                <p className="mt-1 font-display text-lg font-extrabold leading-6 text-[#1d2944]">
                  Finish the report draft
                </p>
                <p className="mt-1 text-sm text-[#55627f]">
                  Eat the frog first, then the day gets lighter.
                </p>
              </div>
              <Check
                className="ml-auto h-5 w-5 shrink-0 text-teal-700"
                aria-hidden
              />
            </div>
          </article>

          <article className="rounded-3xl border border-[#1d2944]/10 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-2 font-display font-extrabold text-[#1d2944]">
                <TrainFront className="h-5 w-5 text-[#2a67b8]" aria-hidden />{" "}
                Train-line schedule
              </p>
              <span className="text-xs font-bold text-teal-800">
                Next in 50 min
              </span>
            </div>
            <div className="relative mt-4 space-y-3 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-0.5 before:bg-[#1d2944]/15">
              {[
                ["8:00", "Breakfast and walk", true],
                ["9:30", "Team standup", false],
                ["5:00", "Dentist", false],
              ].map(([time, label, done]) => (
                <div
                  key={label as string}
                  className="relative flex items-center gap-3 pl-0 text-sm"
                >
                  <span
                    className={`relative z-10 h-4 w-4 rounded-full border-4 border-white shadow ${done ? "bg-teal-500" : "bg-amber-400"}`}
                    aria-hidden
                  />
                  <span className="w-10 font-bold text-[#55627f]">{time}</span>
                  <span className="font-semibold text-[#1d2944]">{label}</span>
                </div>
              ))}
            </div>
          </article>

          <div className="grid grid-cols-2 gap-4">
            <article className="rounded-3xl border border-[#1d2944]/10 bg-white p-4 shadow-sm">
              <p className="font-display font-extrabold text-[#1d2944]">
                Habit lights
              </p>
              <div
                className="mt-3 flex gap-2"
                aria-label="Three of four habits lit"
              >
                {[true, true, true, false].map((lit, index) => (
                  <Flame
                    key={index}
                    className={
                      lit
                        ? "h-7 w-7 fill-amber-300 text-orange-600"
                        : "h-7 w-7 text-slate-300"
                    }
                    aria-hidden
                  />
                ))}
              </div>
              <p className="mt-2 text-xs leading-5 text-[#55627f]">
                Lit when done. No streak to break.
              </p>
            </article>
            <article className="rounded-3xl border border-[#1d2944]/10 bg-white p-4 shadow-sm">
              <p className="flex items-center gap-1.5 font-display font-extrabold text-[#1d2944]">
                <Droplets className="h-5 w-5 text-sky-600" aria-hidden /> Water
              </p>
              <div
                className="mt-3 flex gap-1.5"
                aria-label="Four of six glasses of water"
              >
                {[true, true, true, true, false, false].map((filled, index) => (
                  <span
                    key={index}
                    className={`h-9 flex-1 rounded-b-xl rounded-t-md border ${filled ? "border-sky-300 bg-sky-200" : "border-slate-200 bg-slate-50"}`}
                    aria-hidden
                  />
                ))}
              </div>
              <p className="mt-2 text-xs text-[#55627f]">4 of 6 glasses</p>
            </article>
          </div>

          <p className="flex items-center gap-2 rounded-2xl bg-[#1d2944] px-4 py-3 text-sm font-semibold text-white">
            <MoonStar className="h-5 w-5 shrink-0 text-amber-300" aria-hidden />
            Evening: “How was today?” then Close the day.
          </p>
        </div>
      </div>
    </div>
  );
}

const demoActions = [
  {
    id: "speak",
    label: "🎙️ Speak a task",
    result: "“Dentist tomorrow 5pm” → added to Plan, reminder set.",
  },
  {
    id: "reel",
    label: "🎬 Share a reel",
    result: "Reel saved → planned for Saturday evening, with a nudge.",
  },
  {
    id: "frog",
    label: "🐸 Eat the frog",
    result: "Report draft done by 10. The day just got lighter.",
  },
  {
    id: "habit",
    label: "🪔 Light a habit",
    result: "Walk done — habit lit. No streak, no guilt.",
  },
  {
    id: "money",
    label: "💸 Log a spend",
    result: "₹250 groceries via UPI → tagged, budget updated.",
  },
  {
    id: "food",
    label: "🍽️ Log a meal",
    result: "1,480 kcal · protein ✓ · water 4 of 6 glasses.",
  },
  {
    id: "diary",
    label: "🌙 Close the day",
    result: "Diary drafted from the day you actually lived.",
  },
] as const;

function HeroDemoCaption() {
  const [active, setActive] = useState<(typeof demoActions)[number]>(
    demoActions[0],
  );
  return (
    <div
      className="mx-auto mt-5 max-w-[430px] rounded-3xl border border-[#1d2944]/10 bg-white/90 p-4 shadow-lg backdrop-blur"
      aria-label="Try Dayvune actions"
    >
      <p className="text-xs font-extrabold uppercase tracking-wide text-[#55627f]">
        Try it — tap an action
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {demoActions.map((action) => (
          <button
            key={action.id}
            type="button"
            onClick={() => setActive(action)}
            aria-pressed={active.id === action.id}
            className={`rounded-full px-3 py-1.5 text-sm font-bold transition ${
              active.id === action.id
                ? "bg-[#2a67b8] text-white shadow"
                : "bg-[#eef6ff] text-[#1d2944] hover:bg-[#dbeafe]"
            }`}
          >
            {action.label}
          </button>
        ))}
      </div>
      <p
        key={active.id}
        className="mt-4 rounded-2xl bg-[#fff3ea] px-4 py-3 font-semibold text-[#1d2944]"
        role="status"
      >
        {active.result}
      </p>
    </div>
  );
}

export default function LandingPage() {
  return (
    <PublicShell>
      <section className="relative overflow-hidden px-4 pb-12 pt-12 sm:px-6 sm:pt-16 lg:px-8 lg:pb-16">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_480px_at_15%_0%,rgba(245,158,11,.28),transparent_60%),radial-gradient(800px_460px_at_95%_15%,rgba(45,212,191,.22),transparent_60%)]"
          aria-hidden
        />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[1.05fr_.95fr]">
          <div className="text-center lg:text-left">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#2a67b8]/20 bg-white/80 px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wide text-[#2a67b8]">
              <Sparkles className="h-4 w-4" aria-hidden /> Not a simple planner
            </p>
            <h1 className="mt-6 font-display text-5xl font-extrabold leading-[0.98] tracking-tight text-[#1d2944] sm:text-6xl lg:text-7xl">
              The planner that plans with you, like a friend.
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-[#55627f] lg:mx-0">
              Turn a messy week into a calm, realistic plan in 2 minutes —
              tasks, habits, health, money and journal, all in one place.
            </p>
            <ul className="mx-auto mt-6 grid max-w-2xl gap-3 text-left leading-6 text-[#3d4a6b] lg:mx-0">
              {[
                <>
                  <strong className="text-[#1d2944]">
                    Planning that actually works
                  </strong>{" "}
                  — proven ideas from <em>Atomic Habits</em>,{" "}
                  <em>Eat That Frog!</em> and <em>Deep Work</em> etc., built into
                  your day.
                </>,
                <>
                  <strong className="text-[#1d2944]">Just speak or type</strong>{" "}
                  — tasks, habits, meals and spends. Dayvune’s AI organises
                  them onto one calm page.
                </>,
                <>
                  <strong className="text-[#1d2944]">
                    Reels and videos you save, finally done
                  </strong>{" "}
                  — share them to Dayvune and it plans the day.
                </>,
                <>
                  <strong className="text-[#1d2944]">
                    Your diary and memories write themselves
                  </strong>{" "}
                  — a first draft, with your photos, from the day you actually
                  lived, every evening.
                </>,
              ].map((item, index) => (
                <li key={index} className="flex items-start gap-2.5">
                  <Sparkles
                    className="mt-1 h-5 w-5 shrink-0 text-amber-500"
                    aria-hidden
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
              <Link
                to="/login"
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#2a67b8] px-6 py-4 font-bold text-white shadow-lg shadow-orange-900/20 transition hover:bg-[#1d4e89]"
              >
                Start free <ArrowRight className="h-5 w-5" aria-hidden />
              </Link>
              <a
                href="#features"
                className="inline-flex items-center justify-center rounded-2xl border border-[#1d2944]/15 bg-white px-6 py-4 font-bold text-[#1d2944] shadow-sm transition hover:border-[#1d2944]/30"
              >
                See how it works
              </a>
            </div>
            <ul className="mt-7 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm font-semibold text-[#55627f] lg:justify-start">
              {[
                "No streaks or guilt",
                "Installs from your browser",
                "WhatsApp updates",
              ].map((item) => (
                <li key={item} className="flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-teal-700" aria-hidden /> {item}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="relative mx-auto w-full max-w-[560px]">
              <div
                className="absolute -inset-5 rounded-[3rem] bg-gradient-to-br from-amber-300/50 via-rose-300/30 to-teal-300/40 blur-2xl"
                aria-hidden
              />
              <iframe
                className="relative h-[560px] w-full rounded-[2rem] border border-white/70 bg-white shadow-2xl"
                srcDoc={heroPromoHtml}
                title="Dayvune 15 second promo"
                loading="lazy"
              />
            </div>
            <HeroDemoCaption />
          </div>
        </div>
      </section>

      <DayThread />

      <Suspense
        fallback={
          <div
            className="px-4 py-16 text-center text-sm font-semibold text-[#55627f]"
            role="status"
          >
            Loading Dayvune features…
          </div>
        }
      >
        <LandingSections />
      </Suspense>
    </PublicShell>
  );
}
