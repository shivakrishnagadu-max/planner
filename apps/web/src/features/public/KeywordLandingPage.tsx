import { Link, Navigate, useParams } from "react-router";
import { ArrowRight, Check } from "lucide-react";
import { PublicShell } from "./PublicChrome";
import { KEYWORD_PAGES, keywordPageBySlug } from "./keywordPages";

/**
 * One digital-app keyword landing page (see keywordPages.ts).
 * Copy comes from the shared data file so the prerendered HTML and
 * FAQPage JSON-LD in seo-prerender.ts match this visible page.
 */
export default function KeywordLandingPage({ slug: slugProp }: { slug?: string }) {
  const { slug: param } = useParams();
  const slug = slugProp ?? param;
  const page = slug ? keywordPageBySlug(slug) : undefined;
  if (!page) return <Navigate to="/" replace />;

  const others = KEYWORD_PAGES.filter((p) => p.slug !== page.slug);

  return (
    <PublicShell>
      <section className="px-4 pb-12 pt-12 sm:px-6 sm:pt-16 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-[#2a67b8]/20 bg-white/80 px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wide text-[#2a67b8]">
            Dayvune · digital planner app
          </p>
          <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.05] tracking-tight text-[#1d2944] sm:text-5xl">
            {page.h1}
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-[#55627f]">
            {page.intro}
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              to="/login"
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#2a67b8] px-6 py-4 font-bold text-white shadow-lg shadow-orange-900/20 transition hover:bg-[#1d4e89]"
            >
              Start free <ArrowRight className="h-5 w-5" aria-hidden />
            </Link>
            <Link
              to="/pricing"
              className="inline-flex items-center justify-center rounded-2xl border border-[#1d2944]/15 bg-white px-6 py-4 font-bold text-[#1d2944] shadow-sm transition hover:border-[#1d2944]/30"
            >
              See pricing
            </Link>
          </div>
          <ul className="mt-7 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm font-semibold text-[#55627f]">
            {[
              "Free to start",
              "Installs from your browser",
              "Plans from ₹99/year, no auto-renewal",
            ].map((item) => (
              <li key={item} className="flex items-center gap-1.5">
                <Check className="h-4 w-4 text-teal-700" aria-hidden /> {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="px-4 pb-16 sm:px-6 lg:px-8" aria-label={page.label}>
        <div className="mx-auto grid max-w-5xl gap-6">
          {page.sections.map((section) => (
            <article
              key={section.h2}
              className="rounded-[2rem] border border-[#1d2944]/10 bg-white/80 p-6 shadow-sm sm:p-8"
            >
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#1d2944]">
                {section.h2}
              </h2>
              <p className="mt-3 leading-7 text-[#55627f]">{section.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="px-4 pb-16 sm:px-6 lg:px-8" aria-label="Frequently asked questions">
        <div className="mx-auto max-w-4xl">
          <h2 className="text-center font-display text-3xl font-extrabold tracking-tight text-[#1d2944]">
            Frequently asked questions
          </h2>
          <div className="mt-8 space-y-3">
            {page.faq.map(({ q, a }) => (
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
        </div>
      </section>

      <nav aria-label="More Dayvune app pages" className="px-4 pb-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl text-center">
          <h2 className="font-display text-2xl font-extrabold text-[#1d2944]">
            One digital planner app, five calm sections
          </h2>
          <p className="mt-3 leading-7 text-[#55627f]">
            Today, Plan, Track, Money and Journal — explore the part you came for:
          </p>
          <ul className="mt-5 flex flex-wrap justify-center gap-2">
            {others.map((other) => (
              <li key={other.slug}>
                <Link
                  to={`/${other.slug}`}
                  className="inline-flex rounded-full border border-[#1d2944]/15 bg-white px-4 py-2 text-sm font-bold text-[#2a67b8] shadow-sm hover:underline"
                >
                  {other.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </nav>
    </PublicShell>
  );
}
