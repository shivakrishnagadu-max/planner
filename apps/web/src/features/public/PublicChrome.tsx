import type { ReactNode } from "react";
import { Link, NavLink } from "react-router";
import { ArrowRight, Check } from "lucide-react";
import { SUPPORT_EMAIL } from "@lp/shared";
import { cn } from "@/lib/cn";

export const OPERATOR_NAME = "Dayvune";
export const CONTACT_EMAIL = SUPPORT_EMAIL;


export function DayvuneMark({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      to="/"
      className="inline-flex items-center gap-2.5 rounded-xl"
      aria-label="Dayvune home"
    >
      <img
        src="/mascot.svg"
        alt="Vune, the Dayvune bird"
        width={44}
        height={44}
        className="h-11 w-11 shrink-0 object-contain"
      />
      {!compact && (
        <span className="leading-none">
          <span className="block font-display text-xl font-extrabold tracking-tight text-[#1d2944]">
            Dayvune
          </span>
          <span className="mt-1 hidden text-[11px] font-medium text-[#55627f] sm:block">
            The planner that plans with you, like a friend.
          </span>
        </span>
      )}
    </Link>
  );
}

const navLinkClass =
  "rounded-lg px-2 py-2 text-sm font-semibold text-[#1d2944] transition hover:bg-white/70 hover:text-[#1d2944]";

export function PublicNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-[#1d2944]/10 bg-[#eef6ff]/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 py-3 sm:gap-3 sm:px-6 lg:px-8">
        <DayvuneMark />
        <nav
          aria-label="Public"
          className="ml-auto hidden items-center gap-1 md:flex"
        >
          <a className={navLinkClass} href="/#features">
            Features
          </a>
          <a className={navLinkClass} href="/#how-it-works">
            How it works
          </a>
          <NavLink className={({ isActive }) => cn(navLinkClass, isActive && "bg-white")} to="/pricing">
            Pricing
          </NavLink>
          <a className={navLinkClass} href="/#faq">
            FAQ
          </a>
        </nav>
        <div className="ml-auto flex items-center gap-2 md:ml-3">
          <Link
            to="/login"
            className="whitespace-nowrap rounded-xl px-2 py-2 text-[13px] font-bold text-[#1d2944] transition hover:bg-white sm:px-3 sm:text-sm"
          >
            Sign in
          </Link>
          <Link
            to="/login"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-[#2a67b8] px-3 py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:bg-[#1d4e89] sm:gap-1.5 sm:px-4 sm:text-sm"
          >
            Start free <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>
      <nav
        aria-label="Public mobile"
        className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2 md:hidden"
      >
        <a className={navLinkClass} href="/#features">
          Features
        </a>
        <a className={navLinkClass} href="/#how-it-works">
          How it works
        </a>
        <Link className={navLinkClass} to="/pricing">
          Pricing
        </Link>
        <a className={navLinkClass} href="/#faq">
          FAQ
        </a>
      </nav>
    </header>
  );
}

export function PublicFooter() {
  const links = [
    ["Daily planner app", "/daily-planner-app"],
    ["Habit tracker app", "/habit-tracker-app"],
    ["Journal app", "/journal-app"],
    ["Expense tracker app", "/expense-tracker-app"],
    ["AI day planner", "/ai-day-planner"],
    ["Pricing", "/pricing"],
    ["Terms", "/terms"],
    ["Privacy", "/privacy"],
    ["Refunds", "/refunds"],
    ["Contact", "/contact"],
    ["Shipping / Digital delivery", "/shipping"],
  ] as const;
  return (
    <footer className="border-t border-white/10 bg-[#1d2944] text-[#f7f1df]">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.2fr_2fr] lg:px-8">
        <div>
          <div className="flex items-center gap-2.5">
            <img src="/mascot.svg" alt="Vune, the Dayvune bird" width={44} height={44} className="h-11 w-11 shrink-0 object-contain" />
            <span className="font-display text-xl font-extrabold">Dayvune</span>
          </div>
          <p className="mt-3 max-w-sm text-sm leading-6 text-[#bfdbfe]">
            The digital daily planner app that plans with you, like a friend.
          </p>
          <p className="mt-4 text-xs text-[#93c5fd]">
            Dayvune is operated by {OPERATOR_NAME}. Contact: {CONTACT_EMAIL}.
          </p>
          <p className="mt-2 text-xs text-[#93c5fd]">
            © 2026 Dayvune. All rights reserved.
          </p>
        </div>
        <nav
          aria-label="Footer"
          className="grid grid-cols-2 gap-x-6 gap-y-3 self-start sm:grid-cols-3"
        >
          {links.map(([label, to]) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  "text-sm font-semibold text-[#e0f2fe] hover:text-white",
                  isActive && "text-amber-300",
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </div>
    </footer>
  );
}

export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#eef6ff] text-[#1d2944]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-[#1d2944] focus:px-3 focus:py-2 focus:text-white"
      >
        Skip to content
      </a>
      <PublicNav />
      <main id="main">{children}</main>
      <PublicFooter />
    </div>
  );
}

export function PricingCards({ compact = false }: { compact?: boolean }) {
  const plans = [
    {
      name: "Free",
      price: "₹0",
      note: "Start planning your day without paying first.",
      features: [
        "Today, Plan, Track, Money and Journal",
        "Calendar, tasks, goals and reminders",
        "Habits and gentle daily check-ins",
        "Daily Auto Diary from what you record",
      ],
      cta: "Start free",
      featured: false,
    },
    {
      name: "Founding",
      price: "₹99/year",
      note: "For the first 100 paying customers. Daily WhatsApp reminder included.",
      features: [
        "Everything in Free",
        "Daily WhatsApp reminder",
        "Founding-customer price for the first year",
        "Digital access activated online after payment",
      ],
      cta: "Start free",
      featured: false,
    },
    {
      name: "Base",
      price: "₹299/year",
      note: "After the founding offer ends. Daily WhatsApp reminder included.",
      features: [
        "Everything in Free",
        "Daily WhatsApp reminder",
        "Full planner access for one year",
        "Cancel renewal anytime",
      ],
      cta: "Start free",
      featured: true,
    },
    {
      name: "AI Premium",
      price: "₹499/year",
      note: "AI assistant and extra features, with daily WhatsApp reminder included.",
      features: [
        "Everything in Base",
        "AI assistant and Plan My Day",
        "Extra premium features as they launch",
        "Daily WhatsApp reminder",
      ],
      cta: "Start free",
      featured: false,
    },
  ];
  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4",
        compact && "mx-auto max-w-7xl",
      )}
    >
      {plans.map((plan) => (
        <article
          key={plan.name}
          className={cn(
            "min-w-0 rounded-[2rem] border p-6 shadow-sm",
            plan.featured
              ? "border-[#1d2944] bg-[#1d2944] text-white shadow-xl"
              : "border-[#1d2944]/12 bg-white text-[#1d2944]",
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <h3 className="font-display text-2xl font-extrabold">
              {plan.name}
            </h3>
            {plan.featured && (
              <span className="rounded-full bg-amber-300 px-3 py-1 text-xs font-extrabold text-[#1d2944]">
                Popular
              </span>
            )}
          </div>
          <p
            className={cn(
              "mt-5 whitespace-nowrap font-display text-2xl font-extrabold tracking-tight sm:text-3xl",
              plan.featured ? "text-amber-200" : "text-[#2a67b8]",
            )}
          >
            {plan.price}
          </p>
          <p
            className={cn(
              "mt-2 text-sm leading-6",
              plan.featured ? "text-[#dbeafe]" : "text-[#55627f]",
            )}
          >
            {plan.note}
          </p>
          <ul className="mt-6 space-y-3">
            {plan.features.map((feature) => (
              <li key={feature} className="flex gap-3 text-sm leading-6">
                <Check
                  className={cn(
                    "mt-0.5 h-5 w-5 shrink-0",
                    plan.featured ? "text-teal-300" : "text-teal-700",
                  )}
                  aria-hidden
                />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
          <Link
            to="/login"
            className={cn(
              "mt-8 inline-flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 font-bold transition",
              plan.featured
                ? "bg-amber-300 text-[#1d2944] hover:bg-amber-200"
                : "bg-[#1d2944] text-white hover:bg-[#17143f]",
            )}
          >
            {plan.cta} <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </article>
      ))}
    </div>
  );
}
