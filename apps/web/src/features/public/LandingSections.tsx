import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import {
  BookHeart,
  Bookmark,
  CalendarDays,
  CircleDollarSign,
  Flame,
  HeartPulse,
  Hourglass,
  Leaf,
  MoonStar,
  NotebookPen,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Target,
  Timer,
  Utensils,
  Wallet,
} from "lucide-react";
import { PricingCards } from "./PublicChrome";

function SectionHeading({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl text-center">
      <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-[#2a67b8]">
        {eyebrow}
      </p>
      <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-[#1d2944] sm:text-4xl">
        {title}
      </h2>
      {children && (
        <p className="mt-4 text-base leading-7 text-[#55627f]">{children}</p>
      )}
    </div>
  );
}

const sections = [
  {
    icon: Sun,
    name: "Today",
    text: "Your schedule, must-dos, habits, check-ins and money for today, following the real clock.",
    colour: "bg-amber-100 text-amber-800",
  },
  {
    icon: CalendarDays,
    name: "Plan",
    text: "Calendar, tasks with reminders, goals and saved ideas, drawn as a week you can actually see.",
    colour: "bg-indigo-100 text-indigo-800",
  },
  {
    icon: HeartPulse,
    name: "Track",
    text: "Habits, mood, sleep, water, movement, food and body check-ins without streaks or guilt.",
    colour: "bg-teal-100 text-teal-800",
  },
  {
    icon: Wallet,
    name: "Money",
    text: "Expenses, tags, budgets, bills and subscriptions, with a monthly money jar and plain insights.",
    colour: "bg-emerald-100 text-emerald-800",
  },
  {
    icon: BookHeart,
    name: "Journal",
    text: "A Daily Auto Diary, your own writing, photo memories and a Year in Review.",
    colour: "bg-rose-100 text-rose-800",
  },
];

function FeatureRow({
  icon: Icon,
  eyebrow,
  title,
  children,
  visual,
  reverse = false,
}: {
  icon: typeof Sparkles;
  eyebrow: string;
  title: string;
  children: ReactNode;
  visual: ReactNode;
  reverse?: boolean;
}) {
  return (
    <article className="grid items-center gap-8 rounded-[2rem] border border-[#1d2944]/10 bg-white/80 p-6 shadow-sm sm:p-8 lg:grid-cols-2 lg:gap-12">
      <div className={reverse ? "lg:order-2" : undefined}>
        <span className="inline-flex items-center gap-2 rounded-full bg-[#e2f0ff] px-3 py-1.5 text-xs font-extrabold uppercase tracking-wide text-[#2a67b8]">
          <Icon className="h-4 w-4" aria-hidden /> {eyebrow}
        </span>
        <h3 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-[#1d2944] sm:text-3xl">
          {title}
        </h3>
        <div className="mt-4 space-y-3 leading-7 text-[#55627f]">
          {children}
        </div>
      </div>
      <div className={reverse ? "lg:order-1" : undefined}>{visual}</div>
    </article>
  );
}

function SampleCard({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <div
      className="rounded-[1.75rem] bg-[#1d2944] p-5 text-white shadow-xl sm:p-6"
      aria-label={label}
    >
      {children}
    </div>
  );
}

export default function LandingSections() {
  const [showAllFaqs, setShowAllFaqs] = useState(false);
  return (
    <>
      <section
        id="features"
        className="scroll-mt-28 px-4 py-16 sm:px-6 sm:py-20 lg:px-8"
      >
        <div className="mx-auto max-w-7xl">
          <SectionHeading
            eyebrow="Five calm sections"
            title="Everything for the day, without five different apps"
          >
            Dayvune keeps the shape simple: Today, Plan, Track, Money and
            Journal.
          </SectionHeading>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {sections.map(({ icon: Icon, name, text, colour }) => (
              <article
                key={name}
                className="rounded-[1.75rem] border border-[#1d2944]/10 bg-white p-5 shadow-sm"
              >
                <span
                  className={`grid h-12 w-12 place-items-center rounded-2xl ${colour}`}
                >
                  <Icon className="h-6 w-6" aria-hidden />
                </span>
                <h3 className="mt-4 font-display text-xl font-extrabold text-[#1d2944]">
                  {name}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#55627f]">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section
        className="px-4 pb-16 sm:px-6 sm:pb-20 lg:px-8"
        aria-label="Dayvune features"
      >
        <div className="mx-auto grid max-w-7xl gap-6">
          <FeatureRow
            icon={NotebookPen}
            eyebrow="Daily Auto Diary"
            title="The day writes its first draft"
            visual={
              <SampleCard label="Sample Daily Auto Diary entry">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">
                  Auto-recorded
                </p>
                <p className="mt-3 font-display text-xl font-bold leading-8">
                  A steady morning, two habits lit, and the dentist moved to
                  tomorrow.
                </p>
                <div className="mt-5 space-y-3 text-sm text-[#dbeafe]">
                  <p>🌅 Woke after a good sleep</p>
                  <p>🐸 Finished the report draft</p>
                  <p>💧 Drank 6 glasses of water</p>
                  <p>₹ Spent ₹1,250 · slept well · 2 of 3 habits</p>
                </div>
              </SampleCard>
            }
          >
            <p>
              Your diary timeline is derived from what you actually record —
              events, finished tasks, habits, photos, spending and your own
              entries.
            </p>
            <p>
              Auto-recorded moments stay labelled, your writing stays yours, and
              corrections do not duplicate the record.
            </p>
          </FeatureRow>

          <FeatureRow
            reverse
            icon={Sparkles}
            eyebrow="AI assistant"
            title="Say it plainly. Confirm before it changes anything."
            visual={
              <SampleCard label="Sample assistant commands">
                <div className="space-y-3">
                  {[
                    "Dentist tomorrow 5pm",
                    "I spent 250 on groceries via UPI",
                    "Plan my day",
                    "Save this reel to try Saturday",
                  ].map((command) => (
                    <p
                      key={command}
                      className="rounded-2xl bg-white/10 px-4 py-3 text-sm font-semibold"
                    >
                      “{command}”
                    </p>
                  ))}
                </div>
                <p className="mt-4 text-sm leading-6 text-[#dbeafe]">
                  Important actions ask for confirmation first. Plan My Day
                  proposes slots and saves nothing until you approve.
                </p>
              </SampleCard>
            }
          >
            <p>
              Use voice or text to add plans, log spending, save links and ask
              what is coming up.
            </p>
            <p>
              New events can also fill themselves in from titles like “Dentist
              tomorrow 5pm”, using plain rules that work offline.
            </p>
          </FeatureRow>

          <FeatureRow
            icon={HeartPulse}
            eyebrow="Track without guilt"
            title="Habits without streaks. Food without scolding."
            visual={
              <div className="rounded-[1.75rem] border border-teal-900/10 bg-[#eefaf6] p-5 shadow-sm sm:p-6">
                <div className="flex items-center justify-between">
                  <p className="font-display font-extrabold text-[#134e4a]">
                    Today’s habits
                  </p>
                  <span className="text-xs font-bold text-teal-800">
                    This week, gently
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-4 gap-3 text-center">
                  {["Walk", "Read", "Meditate", "Sleep"].map((habit, index) => (
                    <div key={habit} className="rounded-2xl bg-white p-3">
                      <Flame
                        className={
                          index < 3
                            ? "mx-auto h-7 w-7 fill-amber-300 text-orange-600"
                            : "mx-auto h-7 w-7 text-slate-300"
                        }
                        aria-hidden
                      />
                      <p className="mt-1 text-xs font-bold text-[#1d2944]">
                        {habit}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="mt-5 flex items-center gap-4 rounded-2xl bg-white p-4">
                  <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full border-8 border-amber-200 bg-[#eef6ff] text-teal-800">
                    <Utensils className="h-6 w-6" aria-hidden />
                  </span>
                  <div>
                    <p className="font-display font-extrabold text-[#1d2944]">
                      Today’s plate
                    </p>
                    <p className="mt-1 text-sm leading-6 text-[#55627f]">
                      Calories on the plate; protein, fibre and water around it.
                      Everyday foods in household portions.
                    </p>
                  </div>
                </div>
              </div>
            }
          >
            <p>
              No streak counters and no completion percentages. Habits show the
              week as dots, with a gentle “Back at it today?” after a miss.
            </p>
            <p>
              Food can be logged from your foods, common foods, or a
              description like “rice, lentils and yogurt” — with numbers
              you can check before saving.
            </p>
          </FeatureRow>

          <FeatureRow
            reverse
            icon={Target}
            eyebrow="Focus zone"
            title="One task, one calm timer"
            visual={
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[
                  { icon: Timer, name: "Pomodoro", text: "25/5 or 50/10" },
                  { icon: Flame, name: "Candle", text: "Burns down calmly" },
                  {
                    icon: Hourglass,
                    name: "Hourglass",
                    text: "One block, flip again",
                  },
                  { icon: Leaf, name: "Plant", text: "Seed to flower" },
                  {
                    icon: Sunset,
                    name: "Sunset",
                    text: "Deep work, then rest",
                  },
                ].map(({ icon: Icon, name, text }) => (
                  <div
                    key={name}
                    className="rounded-3xl border border-[#1d2944]/10 bg-white p-4 shadow-sm"
                  >
                    <Icon className="h-7 w-7 text-[#2a67b8]" aria-hidden />
                    <p className="mt-3 font-display font-extrabold text-[#1d2944]">
                      {name}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-[#55627f]">
                      {text}
                    </p>
                  </div>
                ))}
              </div>
            }
          >
            <p>
              Start focus from a task and choose Pomodoro, Candle, Hourglass,
              Plant or Sunset.
            </p>
            <p>
              The timer keeps running while you use the rest of Dayvune and
              survives a reload.
            </p>
          </FeatureRow>

          <div className="grid gap-6 lg:grid-cols-2">
            <article className="rounded-[2rem] border border-[#1d2944]/10 bg-white/80 p-6 shadow-sm sm:p-8">
              <Bookmark className="h-8 w-8 text-[#2a67b8]" aria-hidden />
              <h3 className="mt-4 font-display text-2xl font-extrabold text-[#1d2944]">
                Saved to try
              </h3>
              <p className="mt-3 leading-7 text-[#55627f]">
                Paste or share a reel, video, blog post or idea, add “try this
                on Monday evening”, and turn it into a task when the day comes.
              </p>
              <p className="mt-4 rounded-2xl bg-[#eef6ff] px-4 py-3 text-sm font-semibold text-[#55627f]">
                “Save this link to try Saturday #recipe”
              </p>
            </article>
            <article className="rounded-[2rem] border border-[#1d2944]/10 bg-white/80 p-6 shadow-sm sm:p-8">
              <CircleDollarSign className="h-8 w-8 text-teal-700" aria-hidden />
              <h3 className="mt-4 font-display text-2xl font-extrabold text-[#1d2944]">
                Money in rupees
              </h3>
              <p className="mt-3 leading-7 text-[#55627f]">
                Log UPI, card and cash spending with your own tags. Budgets,
                bills and subscriptions stay in the same calm place as the rest
                of your day.
              </p>
              <p className="mt-4 rounded-2xl bg-[#eefaf6] px-4 py-3 text-sm font-semibold text-[#134e4a]">
                “I spent 300 on the cab, tag it travel”
              </p>
            </article>
          </div>
        </div>
      </section>

      <section
        id="how-it-works"
        className="scroll-mt-28 bg-[#1d2944] px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8"
      >
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-amber-300">
              How it works
            </p>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              A day with Dayvune
            </h2>
            <p className="mt-4 leading-7 text-[#dbeafe]">
              Today changes with the clock, so the page meets you where the day
              actually is.
            </p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              {
                icon: Sunrise,
                title: "Morning",
                text: "Sleep and must-dos lead. See the frog, the train-line schedule and the first small step.",
              },
              {
                icon: Sun,
                title: "Day",
                text: "Tasks, habits, water, food, focus and spending are one tap away as the day unfolds.",
              },
              {
                icon: MoonStar,
                title: "Evening",
                text: "“How was today?” Mood, what got done, and one line that Close the day saves to your journal.",
              },
            ].map(({ icon: Icon, title, text }) => (
              <article
                key={title}
                className="rounded-[1.75rem] border border-white/12 bg-white/[0.07] p-6"
              >
                <Icon className="h-8 w-8 text-amber-300" aria-hidden />
                <h3 className="mt-4 font-display text-xl font-extrabold">
                  {title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#dbeafe]">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section
        id="pricing"
        className="scroll-mt-28 px-4 py-16 sm:px-6 sm:py-20 lg:px-8"
      >
        <div className="mx-auto max-w-7xl">
          <SectionHeading
            eyebrow="Pricing"
            title="Start free. Upgrade when it earns its place."
          >
            Free ₹0, Founding ₹99/year for the first 100 paying customers,
            Base ₹299/year and AI Premium ₹499/year. Paid plans do not
            auto-renew.
          </SectionHeading>
          <div className="mt-10">
            <PricingCards compact />
          </div>
          <p className="mt-6 text-center text-sm text-[#55627f]">
            See the{" "}
            <Link
              className="font-bold text-[#2a67b8] underline underline-offset-4"
              to="/pricing"
            >
              pricing page
            </Link>{" "}
            for digital delivery, cancellation and refund links.
          </p>
        </div>
      </section>

      <section
        id="faq"
        className="scroll-mt-28 px-4 pb-16 sm:px-6 sm:pb-20 lg:px-8"
      >
        <div className="mx-auto max-w-4xl">
          <SectionHeading eyebrow="FAQ" title="Questions, answered plainly" />
          <div className="mt-10 space-y-3">
            {[
              {
                q: "Do I need the Play Store or App Store?",
                a: "No. Dayvune is a web app you can install from your browser. On Android, Chrome can add it to your home screen and Share menu; on iPhone, use Safari’s Add to Home Screen.",
              },
              {
                q: "Is it made for Indian food and rupees?",
                a: "Yes. Common foods include everyday, mostly Indian foods in household portions, and money tracking is designed around rupees, UPI, tags, budgets and bills.",
              },
              {
                q: "Will missing a day break a streak?",
                a: "No. Dayvune does not use streak counters or completion percentages for habits. A missed day is just a day; the next one is a fresh start.",
              },
              {
                q: "Do I have to agree to the Terms before signing up?",
                a: "Yes. The agreement box appears when you choose Sign up, and you must tick it, agreeing to the Terms of Service and acknowledging the Privacy Policy, before creating an account. Signing in does not show the box. New users who continue with Google, and existing users who have not accepted the current legal version, must accept it before entering Dayvune. We record the legal version accepted and the date and time of acceptance. This FAQ is a plain-language summary; the Terms, Privacy and Refunds pages apply if there is any difference.",
              },
              {
                q: "Who can use Dayvune, and who is responsible for my account?",
                a: "Dayvune does not set a minimum age to sign up. If the law where you live requires a parent or legal guardian's consent for you to use Dayvune, that consent is needed. You are responsible for accurate account information, keeping sign-in credentials and devices secure, and activity under your account. One account is for one person; do not share paid access or use another person's account without permission. Email contact@dayvune.com promptly if you suspect unauthorised access.",
              },
              {
                q: "What are the plans, and does my plan auto-renew?",
                a: "Free is ₹0. Founding is ₹99 for one year for the first 100 paying customers. Base is ₹299 for one year. AI Premium is ₹499 for one year. Daily WhatsApp reminders are included with paid plans when that feature launches, for customers who opt in with a mobile number. Paid plans run for one year and do not currently auto-renew; a manual renewal extends your plan by one year from the current expiry date. Cancelling means simply not renewing, and paid access continues until expiry.",
              },
              {
                q: "Can I get a refund? Does Dayvune store my card or UPI details?",
                a: "You may request a full refund within 7 days of payment. After 7 days, refunds are available only for duplicate charges or a successful payment that failed to activate the plan. When a refund is approved, the paid plan ends; approved refunds go through Razorpay to the original payment method, typically 5–7 business days after initiation. Razorpay handles payment credentials: Dayvune does not receive or store full card numbers, UPI PINs or net-banking credentials, only payment-status information such as plan, amount, order ID, payment ID, status and expiry date.",
              },
              {
                q: "What must I not do in Dayvune?",
                a: "Use Dayvune only for lawful personal planning. Do not misuse, disrupt, overload, reverse engineer or attempt unauthorised access to Dayvune or another user's account or data. Do not upload unlawful, infringing or harmful content, or content you do not have the right to use. Do not scrape the service, create accounts in bulk, or circumvent plan limits, payment requirements or security controls. Fair-use limits may apply to AI requests, storage, photo uploads, reminders and other metered features.",
              },
              {
                q: "Who owns my journal, tasks, records and photos?",
                a: "You do. You retain ownership of content you add, including tasks, journal entries, records and photos. Dayvune does not claim ownership of your content and does not sell it. You give Dayvune a limited, non-exclusive licence to store, process, display, back up and transmit your content only as needed to operate, secure and improve the service for you, including generating summaries and diary entries you request.",
              },
              {
                q: "Who owns Dayvune, and can I copy its design, logo or software?",
                a: "© 2026 Dayvune. All rights reserved. Dayvune, its name, logo, software, design, text, graphics, themes and other service content are owned by or licensed to Dayvune and protected by copyright, trademark and other intellectual-property laws. You get a limited, personal, non-exclusive, non-transferable licence to use Dayvune for your own personal planning while you comply with the Terms; no other rights are granted. Do not copy, reproduce, distribute, sell, rent, modify, create derivative works from, or commercially exploit Dayvune or its content except as expressly allowed by the Terms or applicable law. Do not remove proprietary notices, or use the Dayvune name or logo in a way that suggests endorsement or affiliation without written permission.",
              },
              {
                q: "What about third-party software, food data, AI output and feedback?",
                a: "Third-party software, fonts, icons and data remain subject to their own licences and attribution requirements; starter food data is attributed in the service to sources including the Indian Nutrient Databank (INDB) and USDA FoodData Central. Subject to the Terms and third-party rights, you may use AI-generated summaries and diary text created for your account for personal purposes; AI output may not be unique and may resemble output for others. If you send feedback or suggestions, you allow Dayvune to use them to improve the service without payment or restriction, while retaining rights you already have in that feedback.",
              },
              {
                q: "How do I report copyright infringement?",
                a: "Email contact@dayvune.com with your contact details, identification of the copyrighted work, identification of the allegedly infringing material and where it appears, and a statement that you believe in good faith the use is not authorised. Dayvune may remove or disable access to material and may suspend or terminate repeat infringers.",
              },
              {
                q: "What information does Dayvune collect, and who processes it?",
                a: "Account and profile information; planner content you add; reminder preferences and mobile number if you opt in to WhatsApp reminders when launched; device, diagnostic and usage information needed to operate and secure the service; support messages; legal-acceptance records; saved-link preview information; and Razorpay payment-status information. Providers are used only as needed: Microsoft Azure, Microsoft Entra External ID, Google only if you choose Continue with Google, Razorpay, Azure OpenAI and Azure Speech when you use AI or voice features, Meta WhatsApp if you opt in to reminders, Resend when plan emails are enabled, and Google Fonts. Some providers may process information outside India, subject to applicable law and their commitments. Dayvune does not sell personal information or planner content, does not use journal or planner content for advertising, and does not currently use advertising cookies.",
              },
              {
                q: "How is my data protected, and what happens in a breach?",
                a: "Dayvune uses authenticated access, per-user data isolation, private photo storage, encrypted connections, access controls and backups. Payment credentials are handled by Razorpay. No online service can guarantee absolute security, so keep credentials and devices secure and report suspected unauthorised access promptly. If a personal-data breach occurs, Dayvune will assess and contain it, keep records, investigate and remediate, and notify affected users and the Data Protection Board or other regulators where required by applicable law, with the nature of the breach, likely consequences, measures taken and steps users can take.",
              },
              {
                q: "What privacy rights do I have? Can I export or delete my data?",
                a: "You can access and correct much of your information in Dayvune, export your data, delete your account, and withdraw reminder opt-ins. Subject to applicable law, you may also request access, correction, completion, updating, erasure, restriction or withdrawal of consent, nominate another person where law allows, and raise a privacy grievance by emailing contact@dayvune.com from your account email; grievances are acknowledged within 48 hours, with resolution aimed within one month or any shorter legal period. Export first if you want a copy: account deletion permanently deletes planner content from active systems and ends paid access, subject to limited legal, tax, payment, security or dispute retention and backup-cycle removal.",
              },
              {
                q: "Is Dayvune medical, financial or legal advice?",
                a: "No. Dayvune is a personal planning and tracking tool. AI features, summaries, reminders and tracking views are for general information and personal organisation only, not medical, mental-health, financial, tax, legal or other professional advice, and AI output may be incomplete or incorrect. Verify important information, consult a qualified professional for professional decisions, and do not rely on Dayvune for emergencies or time-critical medication, health or payment decisions.",
              },
              {
                q: "Can Dayvune suspend my account? Is availability guaranteed?",
                a: "Dayvune may suspend or terminate access, with notice where reasonably practicable, for material breach of the Terms, misuse, fraud or payment abuse, unpaid amounts, or security, legal or operational risk. You may stop using Dayvune anytime and export or delete your account in the service. Dayvune is provided on an “as available” basis; maintenance, updates, network issues and third-party outages may interrupt it. Liability limits apply only to the maximum extent permitted by law and do not limit non-limitable liability or statutory rights; where liability can be limited, paid-plan liability is capped at the amount paid for that plan in the previous 12 months.",
              },
              {
                q: "Can the Terms or Privacy Policy change? Which law applies?",
                a: "Yes. Material changes will be notified through the service, by email, or by updating the effective date, and apply from the stated effective date; continued use after that date means the updated Terms or Privacy Policy applies. The Terms are governed by the laws of India, with disputes subject to competent courts in India, without affecting consumer rights under applicable law. For legal, privacy, billing or copyright questions, email contact@dayvune.com; for privacy or refund requests, email from your account email and include payment or order ID for billing questions.",
              },
            ]
              .slice(0, showAllFaqs ? undefined : 4)
              .map(({ q, a }) => (
              <details
                key={q}
                className="group rounded-3xl border border-[#1d2944]/10 bg-white p-5 shadow-sm sm:p-6"
              >
                <summary className="cursor-pointer list-none font-display text-lg font-extrabold text-[#1d2944] marker:hidden">
                  {q}
                  <span
                    className="float-right text-[#2a67b8] transition group-open:rotate-45"
                    aria-hidden
                  >
                    +
                  </span>
                </summary>
                <p className="mt-3 leading-7 text-[#55627f]">{a}</p>
              </details>
              ))}
          </div>
          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={() => setShowAllFaqs((v) => !v)}
              aria-expanded={showAllFaqs}
              className="cursor-pointer rounded-full border border-[#1d2944]/15 bg-white px-5 py-2.5 text-sm font-bold text-[#2a67b8] shadow-sm hover:underline"
            >
              {showAllFaqs ? "View less" : "View more"}
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
