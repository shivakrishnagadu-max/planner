/**
 * Digital-app keyword landing pages.
 *
 * One honest page per search intent people actually type ("daily planner
 * app", "habit tracker app", ...), instead of hoping the homepage ranks for
 * all of them — and instead of Google reading Dayvune as a paper planner.
 * Every claim below matches a shipped Dayvune feature; no ratings, user
 * counts or store listings are claimed. This data drives BOTH the React
 * page (KeywordLandingPage.tsx) and the build-time prerender
 * (seo-prerender.ts), so visible copy and FAQPage JSON-LD cannot drift.
 */
export interface KeywordPage {
  slug: string;
  /** Short label for footer / internal links. */
  label: string;
  title: string;
  description: string;
  h1: string;
  intro: string;
  sections: { h2: string; body: string }[];
  faq: { q: string; a: string }[];
}

const installFaq = {
  q: 'Do I need the Play Store or App Store to use Dayvune?',
  a: 'No. Dayvune is a web app you can install from your browser. On Android, Chrome can add it to your home screen; on iPhone, use Safari\u2019s Add to Home Screen.',
};

const priceFaq = {
  q: 'How much does Dayvune cost?',
  a: 'Dayvune is free to start. Paid plans are Founding \u20B999/year for the first 100 paying customers, Base \u20B9299/year, and AI Premium \u20B9499/year. Paid plans do not auto-renew, and there is a 7-day full refund.',
};

export const KEYWORD_PAGES: KeywordPage[] = [
  {
    slug: 'daily-planner-app',
    label: 'Daily planner app',
    title: 'Daily Planner App — Dayvune | Online Day Planner for Tasks, Habits & Journal',
    description:
      'Dayvune is a digital daily planner app for India: plan tasks, habits, money and journal in one calm online planner. Free to start, plans from \u20B999/year, no auto-renewal.',
    h1: 'A digital daily planner app that plans with you',
    intro:
      'Dayvune is an online day planner app — not a paper notebook. Turn a messy week into a calm, realistic plan in about two minutes: tasks, habits, health, money and journal in one place, on your phone or computer.',
    sections: [
      {
        h2: 'Plan your day online, hour by hour',
        body: 'The Today screen follows the real clock: sleep and must-dos in the morning, tasks, habits, water, food and focus through the day, and a gentle \u201CHow was today?\u201D in the evening. Your schedule is drawn as a train line you can actually see, with reminders for what matters.',
      },
      {
        h2: 'Tasks, calendar and goals in one planner app',
        body: 'Plan holds your calendar, tasks with reminders, goals and saved ideas. Pick one \u201Cfrog\u201D — the task that makes the day lighter once done — and let the rest of the day arrange itself around it.',
      },
      {
        h2: 'More than a to-do list app',
        body: 'A normal to-do app stops at tasks. Dayvune also tracks habits without streaks, logs money in rupees, and writes a first draft of your diary from the day you actually lived — so planning, tracking and remembering live in one digital planner instead of five apps.',
      },
    ],
    faq: [
      {
        q: 'What is the best daily planner app for beginners?',
        a: 'The best daily planner app is the one you will open every day. Dayvune is built to be calm and guilt-free: no streak counters, no completion percentages, and a Today page that meets you where the day actually is. It is free to start, so you can try it before paying.',
      },
      {
        q: 'Is Dayvune a paper planner or a digital planner app?',
        a: 'Dayvune is a digital planner app that runs in your browser and installs to your home screen. Nothing is shipped to you; paid access is activated online.',
      },
      installFaq,
      priceFaq,
    ],
  },
  {
    slug: 'habit-tracker-app',
    label: 'Habit tracker app',
    title: 'Habit Tracker App Without Streaks — Dayvune | Gentle Habit Tracking Online',
    description:
      'Dayvune is a habit tracker app with no streaks and no guilt: track habits, mood, sleep, water and food online, alongside your tasks, money and journal. Free to start.',
    h1: 'A habit tracker app without streaks or guilt',
    intro:
      'Most habit tracker apps punish a missed day with a broken streak. Dayvune tracks your habits as lights for the week — lit when done, quiet when not — with a gentle \u201CBack at it today?\u201D instead of a reset to zero.',
    sections: [
      {
        h2: 'Track habits, mood, sleep, water and food',
        body: 'The Track section covers habits, mood, sleep, water, movement, food and body check-ins. Log everyday, mostly Indian foods in household portions, with numbers you can check before saving.',
      },
      {
        h2: 'Habits next to your tasks, not in a separate app',
        body: 'Because Dayvune is also your daily planner, habits sit beside your schedule and tasks on the Today screen. A morning walk, reading, or meditation is planned and tracked in the same place.',
      },
      {
        h2: 'See the week, not a streak',
        body: 'Habits show the week as dots so one busy day does not erase a good week. Your diary timeline also records the habits you did, so progress is visible even when life is uneven.',
      },
    ],
    faq: [
      {
        q: 'Which habit tracker app has no streaks?',
        a: 'Dayvune does not use streak counters or completion percentages for habits. A missed day is just a day; the next one is a fresh start.',
      },
      {
        q: 'Can I track water, sleep and mood in Dayvune?',
        a: 'Yes. Dayvune tracks habits together with mood, sleep, water, movement, food and body check-ins in its Track section.',
      },
      installFaq,
      priceFaq,
    ],
  },
  {
    slug: 'journal-app',
    label: 'Journal app',
    title: 'Journal App & Digital Diary — Dayvune | Daily Auto Diary With Photos',
    description:
      'Dayvune is a journal app and digital diary that drafts your day for you: events, tasks, habits, spending and photos become a Daily Auto Diary you can edit. Free to start.',
    h1: 'A journal app where the day writes its first draft',
    intro:
      'Blank-page journaling is hard to keep up. Dayvune is a digital diary app that builds a first draft of your day from what you actually recorded — events, finished tasks, habits, photos, spending and your own entries — every evening.',
    sections: [
      {
        h2: 'Daily Auto Diary, labelled honestly',
        body: 'Auto-recorded moments stay labelled, your writing stays yours, and corrections do not duplicate the record. You edit the draft, add photos, and close the day in a minute.',
      },
      {
        h2: 'Photo memories and a Year in Review',
        body: 'Journal holds your Daily Auto Diary, your own writing, photo memories and a Year in Review, so a year of small days becomes something you can actually look back on.',
      },
      {
        h2: 'Your journal, your content',
        body: 'You own the journal entries, records and photos you add. Dayvune does not sell your content or use it for advertising, and you can export your data or delete your account.',
      },
    ],
    faq: [
      {
        q: 'What is a Daily Auto Diary?',
        a: 'It is a diary timeline Dayvune derives from what you record during the day — events, finished tasks, habits, photos, spending and your own entries — so the first draft of your journal entry already exists in the evening.',
      },
      {
        q: 'Can I write my own journal entries in Dayvune?',
        a: 'Yes. Alongside the Auto Diary you can write your own entries and add photo memories. Your writing is kept separate from auto-recorded moments.',
      },
      installFaq,
      priceFaq,
    ],
  },
  {
    slug: 'expense-tracker-app',
    label: 'Expense tracker app',
    title: 'Expense Tracker App for India — Dayvune | Track UPI, Cash & Card Spending in \u20B9',
    description:
      'Dayvune is an expense tracker app built around rupees: log UPI, card and cash spending with tags, budgets, bills and subscriptions — inside your daily planner. Free to start.',
    h1: 'An expense tracker app built around rupees',
    intro:
      'Log UPI, card and cash spending in seconds — type or say \u201CI spent 300 on the cab, tag it travel\u201D — and see budgets, bills and subscriptions in the same calm place as the rest of your day.',
    sections: [
      {
        h2: 'Money tracking inside your daily planner',
        body: 'Spending usually happens inside a planned day: travel, food, bills. Dayvune keeps expenses, tags, budgets, bills and subscriptions in its Money section, next to your tasks and habits, with a monthly money jar and plain insights.',
      },
      {
        h2: 'Made for UPI, cash and card in India',
        body: 'Money in Dayvune is designed around Indian rupees and everyday Indian spending — UPI payments, cash, cards, household food costs and monthly bills — rather than dollar-first budgeting categories.',
      },
      {
        h2: 'Honest limits',
        body: 'Dayvune is a personal money record you keep yourself; it is not a bank, does not connect to your bank account, and is not financial advice. That also means no bank credentials are ever asked for.',
      },
    ],
    faq: [
      {
        q: 'Can I track UPI and cash expenses in Dayvune?',
        a: 'Yes. You can log UPI, card and cash spending with your own tags, and track budgets, bills and subscriptions in rupees.',
      },
      {
        q: 'Does Dayvune connect to my bank account?',
        a: 'No. Dayvune is a personal planner and money record you maintain yourself. It does not connect to your bank and never asks for bank credentials.',
      },
      installFaq,
      priceFaq,
    ],
  },
  {
    slug: 'ai-day-planner',
    label: 'AI day planner',
    title: 'AI Day Planner App — Dayvune | Plan My Day With an AI Assistant',
    description:
      'Dayvune is an AI day planner app: say or type tasks, habits, meals and spends, and Plan My Day proposes a realistic schedule you approve before anything is saved. Free to start.',
    h1: 'An AI day planner that asks before it changes anything',
    intro:
      'Just speak or type — \u201CDentist tomorrow 5pm\u201D, \u201CI spent 250 on groceries via UPI\u201D, \u201CPlan my day\u201D — and Dayvune\u2019s AI assistant organises it onto one calm page, confirming before important actions.',
    sections: [
      {
        h2: 'Plan My Day, with your approval',
        body: 'Plan My Day proposes time slots for your tasks and saves nothing until you approve. The plan stays realistic because it is built around your calendar, habits and the one task that matters most.',
      },
      {
        h2: 'Voice and text capture for the whole day',
        body: 'Use voice or text to add plans, log spending, save links and reels to try later, and ask what is coming up. New events can also fill themselves in from titles like \u201CDentist tomorrow 5pm\u201D using plain rules that work offline.',
      },
      {
        h2: 'AI with clear limits and caps',
        body: 'AI assistance has monthly request caps by plan, shown in Settings, so costs stay predictable. AI output can be incomplete or incorrect, so Dayvune asks you to confirm before it changes your planner.',
      },
    ],
    faq: [
      {
        q: 'How does the AI day planner work?',
        a: 'Tell Dayvune your tasks in plain words, by voice or text. Plan My Day proposes a schedule around your calendar and habits, and nothing is saved until you approve it.',
      },
      {
        q: 'Which Dayvune plan includes the AI assistant?',
        a: 'AI assistance is available with monthly request caps by plan, with the highest cap on AI Premium at \u20B9499/year. Dayvune is free to start, and paid plans do not auto-renew.',
      },
      installFaq,
      priceFaq,
    ],
  },
];

export const keywordPageBySlug = (slug: string): KeywordPage | undefined =>
  KEYWORD_PAGES.find((p) => p.slug === slug);
