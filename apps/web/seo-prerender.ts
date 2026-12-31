import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRICING_FAQ } from './src/features/public/pricingFaq';
import { KEYWORD_PAGES } from './src/features/public/keywordPages';

/**
 * Build-time prerender for public marketing routes.
 *
 * Azure Static Web Apps serves the generated <route>.html files (see
 * public/staticwebapp.config.json rewrites), so crawlers and link previews
 * that do not run JavaScript still see real headings, copy, prices, links,
 * per-route head tags and JSON-LD in the initial HTML. The React app boots
 * from the same file and replaces the static snapshot inside #root.
 * Signed-in app routes are untouched and stay client-rendered.
 */

const SITE = 'https://dayvune.com';
const OG_IMAGE = `${SITE}/og/dayvune-og.png`;

const organization = {
  '@type': 'Organization',
  '@id': `${SITE}/#organization`,
  name: 'Dayvune',
  url: `${SITE}/`,
  logo: `${SITE}/icon-512.png`,
  email: 'contact@dayvune.com',
  description:
    'Dayvune is a digital personal planner with calendar, tasks, goals, habits, tracking, money records, journal, reminders and AI assistance.',
  contactPoint: {
    '@type': 'ContactPoint',
    email: 'contact@dayvune.com',
    contactType: 'customer support',
    availableLanguage: ['en'],
    hoursAvailable: {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      opens: '10:00',
      closes: '18:00',
    },
  },
  // sameAs intentionally omitted until genuine official profile URLs exist.
};

const website = {
  '@type': 'WebSite',
  '@id': `${SITE}/#website`,
  name: 'Dayvune',
  url: `${SITE}/`,
  publisher: { '@id': `${SITE}/#organization` },
  inLanguage: 'en-IN',
};

const softwareApplication = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  '@id': `${SITE}/pricing#software`,
  name: 'Dayvune',
  url: `${SITE}/`,
  applicationCategory: 'ProductivityApplication',
  operatingSystem: 'Web',
  description:
    'Personal planner with calendar, tasks, goals, habits, tracking, money records, journal, reminders and AI assistance.',
  publisher: { '@id': `${SITE}/#organization` },
  offers: [
    { '@type': 'Offer', name: 'Free', price: '0', priceCurrency: 'INR', url: `${SITE}/pricing`, availability: 'https://schema.org/InStock' },
    {
      '@type': 'Offer',
      name: 'Founding',
      description: 'Founding plan for the first 100 paying customers. Per year, no auto-renewal.',
      price: '99',
      priceCurrency: 'INR',
      url: `${SITE}/pricing`,
      availability: 'https://schema.org/LimitedAvailability',
    },
    {
      '@type': 'Offer',
      name: 'Base',
      description: 'Base plan, per year, no auto-renewal.',
      price: '299',
      priceCurrency: 'INR',
      url: `${SITE}/pricing`,
      availability: 'https://schema.org/InStock',
    },
    {
      '@type': 'Offer',
      name: 'AI Premium',
      description: 'AI Premium plan, per year, no auto-renewal.',
      price: '499',
      priceCurrency: 'INR',
      url: `${SITE}/pricing`,
      availability: 'https://schema.org/InStock',
    },
  ],
};


const faqPage = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: PRICING_FAQ.map(({ q, a }) => ({
    '@type': 'Question',
    name: q,
    acceptedAnswer: { '@type': 'Answer', text: a },
  })),
};

const footer = `<footer><nav aria-label="Footer">
<a href="/daily-planner-app">Daily planner app</a> · <a href="/habit-tracker-app">Habit tracker app</a> · <a href="/journal-app">Journal app</a> · <a href="/expense-tracker-app">Expense tracker app</a> · <a href="/ai-day-planner">AI day planner</a> · <a href="/pricing">Pricing</a> · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a> ·
<a href="/refunds">Refunds</a> · <a href="/contact">Contact</a> · <a href="/shipping">Shipping / Digital delivery</a>
</nav><p>Dayvune is operated by Dayvune. Contact: <a href="mailto:contact@dayvune.com">contact@dayvune.com</a>.</p></footer>`;

const shell = (main: string) =>
  `<div style="min-height:100dvh;background:#eef6ff;color:#1d2944;font-family:system-ui,sans-serif">` +
  `<header style="padding:16px 24px"><a href="/" aria-label="Dayvune home">` +
  `<img src="/mascot.svg" alt="Vune, the Dayvune bird" width="44" height="44" /> <strong>Dayvune</strong></a>` +
  ` <nav aria-label="Public"><a href="/pricing">Pricing</a> · <a href="/login">Sign in</a> · <a href="/login">Start free</a></nav></header>` +
  `<main style="max-width:960px;margin:0 auto;padding:24px">${main}</main>` +
  `<div style="max-width:960px;margin:0 auto;padding:24px">${footer}</div></div>`;

const pricingFaqHtml =
  `<section><h2>Frequently asked questions</h2>` +
  PRICING_FAQ.map(({ q, a }) => `<h3>${q}</h3><p>${a}</p>`).join('') +
  `</section>`;

interface PublicRoute {
  /** Output file base name; 'index' overwrites the SPA entry for `/`. */
  file: string;
  path: string;
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
  robots: string;
  jsonLd?: unknown[];
  body: string;
}

export const PUBLIC_ROUTES: PublicRoute[] = [
  {
    file: 'index',
    path: '/',
    title: 'Dayvune — Digital Daily Planner App for Tasks, Habits, Journal & Money',
    description:
      'Dayvune is a digital daily planner app for India: tasks, habits, journal, money in rupees and AI day planning in one calm online planner. Free to start, plans from ₹99/year.',
    ogTitle: 'Dayvune — Digital Daily Planner App for Tasks, Habits, Journal & Money',
    ogDescription:
      'An online planner app that plans with you, like a friend. Tasks, habits, journal and money in rupees — free to start, no auto-renewal.',
    robots: 'index, follow',
    jsonLd: [{ '@context': 'https://schema.org', '@graph': [organization, website] }],
    body: shell(
      `<p>Digital daily planner app · made for India</p><h1>The digital daily planner app that plans with you, like a friend.</h1>` +
        `<p>Dayvune is an online planner app — not a paper notebook. Turn a messy week into a calm, realistic plan in 2 minutes: tasks, habits, health, money in rupees and journal, all in one place.</p>` +
        `<ul><li><strong>Planning that actually works</strong> — proven ideas from Atomic Habits, Eat That Frog! and Deep Work, built into your day.</li>` +
        `<li><strong>Just speak or type</strong> — tasks, habits, meals and spends. Dayvune's AI organises them onto one calm page.</li>` +
        `<li><strong>Reels and videos you save, finally done</strong> — share them to Dayvune and it plans the day.</li>` +
        `<li><strong>Your diary and memories write themselves</strong> — a first draft, with your photos, from the day you actually lived, every evening.</li></ul>` +
        `<p><a href="/login">Start free</a> · <a href="/pricing">See pricing</a></p>` +
        `<h2>One planner app for every part of the day</h2><ul><li><a href="/daily-planner-app">Daily planner app</a> — plan tasks, calendar and goals online.</li><li><a href="/habit-tracker-app">Habit tracker app</a> — habits without streaks or guilt.</li><li><a href="/journal-app">Journal app</a> — a Daily Auto Diary drafted from your day.</li><li><a href="/expense-tracker-app">Expense tracker app</a> — UPI, card and cash spending in rupees.</li><li><a href="/ai-day-planner">AI day planner</a> — Plan My Day proposals you approve first.</li></ul>` +
        `<h2>Start free. Upgrade when it earns its place.</h2>` +
        `<p>Free ₹0, Founding ₹99/year for the first 100 paying customers, Base ₹299/year and AI Premium ₹499/year. Paid plans do not auto-renew. 7-day full refund.</p>` +
        `<h2>Questions, answered plainly</h2>` +
        `<h3>Do I need the Play Store or App Store?</h3><p>No. Dayvune is a web app you can install from your browser.</p>` +
        `<h3>Will missing a day break a streak?</h3><p>No. Dayvune does not use streak counters or completion percentages for habits.</p>`,
    ),
  },
  {
    file: 'pricing',
    path: '/pricing',
    title: 'Pricing — Dayvune | Free, Founding ₹99, Base ₹299, AI Premium ₹499 per year',
    description:
      'Digital planner app pricing: Free ₹0, Founding ₹99/year for the first 100 paying customers, Base ₹299/year and AI Premium ₹499/year. No auto-renewal, 7-day full refund.',
    ogTitle: 'Dayvune Pricing — plans from ₹99/year, no auto-renewal',
    ogDescription:
      'Free ₹0 · Founding ₹99/year (first 100 paying customers) · Base ₹299/year · AI Premium ₹499/year. 7-day full refund.',
    robots: 'index, follow',
    jsonLd: [softwareApplication, faqPage],
    body: shell(
      `<h1>Pricing</h1>` +
        `<p>Dayvune is a digital service. Start free, choose Founding or Base, or AI Premium for AI and extra features.</p>` +
        `<h2>Plans and prices</h2><ul>` +
        `<li>Free: ₹0. Core planning features at no charge.</li>` +
        `<li>Founding: ₹99 for one year, for the first 100 paying customers.</li>` +
        `<li>Base: ₹299 for one year after the founding offer ends.</li>` +
        `<li>AI Premium: ₹499 for one year, including AI assistant and extra premium features.</li>` +
        `<li>Prices are in Indian rupees (INR). The final amount payable, including taxes if applicable, is shown at Razorpay checkout before you pay.</li></ul>` +
        `<h2>Billing, renewal and cancellation</h2>` +
        `<p>Payments are processed through Razorpay. Paid plans run for one year from activation. There is currently no auto-renewal and no automatic debit at the end of the year.</p>` +
        `<h2>Refunds</h2><p>You may request a full refund within 7 days of payment. See the <a href="/refunds">Refunds and Cancellation page</a>.</p>` +
        pricingFaqHtml,
    ),
  },
  {
    file: 'login',
    path: '/login',
    title: 'Sign in — Dayvune',
    description: 'Sign in to Dayvune, the digital daily planner app, with your email and password, or create your free Dayvune account.',
    ogTitle: 'Sign in — Dayvune',
    ogDescription: 'Sign in to Dayvune, the planner that plans with you, like a friend.',
    robots: 'noindex, nofollow',
    body: shell(
      `<h1>Welcome to Dayvune</h1><p>The planner that plans with you, like a friend.</p>` +
        `<p>Sign in or sign up with email and password.</p>` +
        `<p><a href="/login">Sign in</a> · <a href="/login">Sign up</a> · <a href="/">Back to Dayvune home</a></p>` +
        `<p>Forgot your password? Use the Forgot password option on the sign-in form. Still stuck? Email <a href="mailto:contact@dayvune.com">contact@dayvune.com</a> (Mon–Sat, 10am–6pm IST).</p>`,
    ),
  },
  {
    file: 'terms',
    path: '/terms',
    title: 'Terms of Service — Dayvune',
    description:
      'Dayvune Terms of Service: plans and pricing (₹99/₹299/₹499 per year), no auto-renewal, 7-day full refund, acceptable use and account terms.',
    ogTitle: 'Terms of Service — Dayvune',
    ogDescription: 'Dayvune plans, pricing, refunds and account terms.',
    robots: 'index, follow',
    body: shell(
      `<h1>Terms of Service</h1><p>These terms govern your use of Dayvune, a digital daily planner app service.</p>` +
        `<p>Current plans are Free (₹0), Founding (₹99 for one year, for the first 100 paying customers), Base (₹299 for one year) and AI Premium (₹499 for one year), as described on the <a href="/pricing">pricing page</a>. Paid plans do not auto-renew. You may request a full refund within 7 days of payment; see <a href="/refunds">Refunds and Cancellation</a>.</p>` +
        `<p>Questions: <a href="mailto:contact@dayvune.com">contact@dayvune.com</a>. See also the <a href="/privacy">Privacy Policy</a>.</p>`,
    ),
  },
  {
    file: 'privacy',
    path: '/privacy',
    title: 'Privacy Policy — Dayvune',
    description:
      'Dayvune digital planner app Privacy Policy: what data we collect, the service providers we use, analytics, and your choices and rights.',
    ogTitle: 'Privacy Policy — Dayvune',
    ogDescription: 'How Dayvune handles your data, service providers, analytics and your choices.',
    robots: 'index, follow',
    body: shell(
      `<h1>Privacy Policy</h1><p>This policy explains what information Dayvune collects, how it is used, who processes it, and the choices you have.</p>` +
        `<h2>Service providers</h2><p>We use trusted service providers only as needed to run Dayvune, including Microsoft Azure, Microsoft Entra External ID, Google sign-in if you choose it, Razorpay, Azure OpenAI and Azure Speech for AI and voice features, Meta WhatsApp for reminders, Resend for plan emails, Google Fonts, and Google Analytics for website analytics. Microsoft Clarity may be used on public website pages only, when enabled, with text masking.</p>` +
        `<h2>Analytics</h2><p>We use Google Analytics 4 to understand how visitors use our public website. We do not send Google Analytics the contents of your planner, journal, habits, or money records.</p>` +
        `<p>Privacy contact: <a href="mailto:contact@dayvune.com">contact@dayvune.com</a>.</p>`,
    ),
  },
  {
    file: 'refunds',
    path: '/refunds',
    title: 'Refund Policy — Dayvune',
    description: 'Dayvune digital planner app refund policy: 7-day full refund window and how to request a refund.',
    ogTitle: 'Refunds and Cancellation — Dayvune',
    ogDescription: 'Dayvune paid plans are digital services. 7-day full refund policy.',
    robots: 'index, follow',
    body: shell(
      `<h1>Refunds and Cancellation</h1><p>Dayvune paid plans are digital services. This page explains the 7-day refund policy, cancellation, and how approved refunds are paid.</p>` +
        `<h2>Refund eligibility</h2><p>Request a refund within 7 days of payment and we will refund the full amount paid for that plan, no questions asked. Paid plans do not currently auto-renew, so there is no automatic debit to cancel.</p>` +
        `<p>To request a refund, email <a href="mailto:contact@dayvune.com">contact@dayvune.com</a> from your Dayvune account email with your Razorpay payment ID and/or order ID.</p>`,
    ),
  },
  {
    file: 'contact',
    path: '/contact',
    title: 'Contact — Dayvune',
    description:
      'Contact Dayvune digital planner app support at contact@dayvune.com, Monday to Saturday 10am–6pm IST. We reply within about 2 business days.',
    ogTitle: 'Contact — Dayvune',
    ogDescription: 'Dayvune support: contact@dayvune.com, Mon–Sat 10am–6pm IST, replies in about 2 business days.',
    robots: 'index, follow',
    body: shell(
      `<h1>Contact</h1><p>Questions about Dayvune, billing, refunds, privacy or your account can be sent to the contact below.</p>` +
        `<h2>Support</h2><p>Email: <a href="mailto:contact@dayvune.com">contact@dayvune.com</a></p>` +
        `<p>Support hours: Monday to Saturday, 10am–6pm IST. Typical response time: within 2 business days.</p>`,
    ),
  },
  {
    file: 'shipping',
    path: '/shipping',
    title: 'Shipping / Digital Delivery — Dayvune',
    description: 'Dayvune is a digital daily planner app service; no physical shipping. Delivery of paid plans is instant online.',
    ogTitle: 'Shipping / Digital Delivery — Dayvune',
    ogDescription: 'Dayvune is a digital service. No physical product is shipped.',
    robots: 'index, follow',
    body: shell(
      `<h1>Shipping / Digital Delivery</h1><p>Dayvune is a digital service. No physical product is shipped.</p>` +
        `<h2>Online activation</h2><p>After successful payment through Razorpay, access is activated online, usually immediately, for the Dayvune account used at checkout.</p>` +
        `<p>If paid access is still not active within 24 hours, contact <a href="mailto:contact@dayvune.com">contact@dayvune.com</a>.</p>`,
    ),
  },
  ...KEYWORD_PAGES.map((page) => ({
    file: page.slug,
    path: `/${page.slug}`,
    title: page.title,
    description: page.description,
    ogTitle: page.title,
    ogDescription: page.description,
    robots: 'index, follow',
    jsonLd: [
      softwareApplication,
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: page.faq.map(({ q, a }) => ({
          '@type': 'Question',
          name: q,
          acceptedAnswer: { '@type': 'Answer', text: a },
        })),
      },
    ],
    body: shell(
      `<p>Dayvune · digital planner app</p><h1>${page.h1}</h1><p>${page.intro}</p>` +
        `<p><a href="/login">Start free</a> · <a href="/pricing">See pricing</a></p>` +
        page.sections.map((s) => `<h2>${s.h2}</h2><p>${s.body}</p>`).join('') +
        `<section><h2>Frequently asked questions</h2>` +
        page.faq.map(({ q, a }) => `<h3>${q}</h3><p>${a}</p>`).join('') +
        `</section><h2>One digital planner app, five calm sections</h2><ul>` +
        KEYWORD_PAGES.filter((p) => p.slug !== page.slug)
          .map((p) => `<li><a href="/${p.slug}">${p.label}</a></li>`)
          .join('') +
        `</ul>`,
    ),
  })),
  {
    file: '404',
    path: '/404',
    title: 'Page not found — Dayvune',
    description: 'This Dayvune page could not be found. Go to the Dayvune home page, pricing, or contact support.',
    ogTitle: 'Page not found — Dayvune',
    ogDescription: 'This Dayvune page could not be found.',
    robots: 'noindex, nofollow',
    body: shell(
      `<h1>Page not found</h1><p>The page you are looking for does not exist or may have moved.</p>` +
        `<p><a href="/">Home</a> · <a href="/pricing">Pricing</a> · <a href="/contact">Contact</a></p>` +
        `<p>Still stuck? Email <a href="mailto:contact@dayvune.com">contact@dayvune.com</a>.</p>`,
    ),
  },
];

function setMeta(html: string, pattern: RegExp, replacement: string): string {
  return pattern.test(html) ? html.replace(pattern, replacement) : html;
}

export function renderPublicRoute(indexHtml: string, route: PublicRoute): string {
  const url = `${SITE}${route.path === '/' ? '/' : route.path}`;
  let out = indexHtml;
  out = setMeta(out, /<title>[^<]*<\/title>/, `<title>${route.title}</title>`);
  out = setMeta(out, /(<meta name="description" content=")[^"]*(")/, `$1${route.description}$2`);
  out = setMeta(out, /(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`);
  out = setMeta(out, /(<meta property="og:title" content=")[^"]*(")/, `$1${route.ogTitle}$2`);
  out = setMeta(out, /(<meta property="og:description" content=")[^"]*(")/, `$1${route.ogDescription}$2`);
  out = setMeta(out, /(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`);
  out = setMeta(out, /(<meta property="og:image" content=")[^"]*(")/, `$1${OG_IMAGE}$2`);
  out = setMeta(out, /(<meta name="twitter:title" content=")[^"]*(")/, `$1${route.ogTitle}$2`);
  out = setMeta(out, /(<meta name="twitter:description" content=")[^"]*(")/, `$1${route.ogDescription}$2`);
  out = setMeta(out, /(<meta name="twitter:image" content=")[^"]*(")/, `$1${OG_IMAGE}$2`);

  const extraHead = [
    `<meta name="robots" content="${route.robots}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="Dayvune — the planner that plans with you, like a friend" />`,
    ...(route.jsonLd ?? []).map(
      (block) => `<script type="application/ld+json">${JSON.stringify(block)}</script>`,
    ),
  ].join('\n    ');
  out = out.replace('</head>', `    ${extraHead}\n  </head>`);
  out = out.replace('<div id="root"></div>', `<div id="root">${route.body}</div>`);
  return out;
}

export function publicPrerenderPages() {
  return {
    name: 'public-prerender-pages',
    closeBundle() {
      const dist = join(process.cwd(), 'dist');
      const indexPath = join(dist, 'index.html');
      if (!existsSync(indexPath)) return;
      const html = readFileSync(indexPath, 'utf8');
      for (const route of PUBLIC_ROUTES) {
        writeFileSync(join(dist, `${route.file}.html`), renderPublicRoute(html, route));
      }
    },
  };
}
