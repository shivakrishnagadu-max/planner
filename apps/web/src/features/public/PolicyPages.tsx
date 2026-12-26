import type { ReactNode } from "react";
import { Link } from "react-router";
import {
  PricingCards,
  PublicShell,
  TODO_CONTACT_EMAIL,
  TODO_LEGAL_NAME,
} from "./PublicChrome";

function PolicyPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <PublicShell>
      <article className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-[#2a67b8]">
          Dayvune
        </p>
        <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-[#1d2944] sm:text-5xl">
          {title}
        </h1>
        <p className="mt-5 text-lg leading-8 text-[#55627f]">{intro}</p>
        <div className="mt-8 rounded-3xl border border-amber-300 bg-amber-50 p-5 text-sm leading-6 text-amber-950">
          <strong>TODO before paid launch:</strong> replace every bracketed
          placeholder on this page, confirm the final wording, and update the
          effective date.
        </div>
        <div className="prose-policy mt-10 space-y-8">{children}</div>
      </article>
    </PublicShell>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#1d2944]">
        {title}
      </h2>
      <div className="mt-3 space-y-3 leading-7 text-[#55627f]">{children}</div>
    </section>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-2 pl-6">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export function PricingPage() {
  return (
    <PolicyPage
      title="Pricing"
      intro="Dayvune is a digital service. Start free, choose Founding or Base for daily WhatsApp reminders, or AI Premium for AI and extra features."
    >
      <PricingCards />
      <Section title="Digital delivery">
        <p>
          There is no physical shipping. Paid access is activated online for
          your Dayvune account after successful payment. See{" "}
          <Link
            className="font-bold text-[#2a67b8] underline underline-offset-4"
            to="/shipping"
          >
            Shipping / Digital delivery
          </Link>
          .
        </p>
      </Section>
      <Section title="Billing and cancellation">
        <Bullets
          items={[
            "Founding: ₹99 for the first year, for the first 500 paying customers",
            "Base: ₹299/year after the founding offer",
            "AI Premium: ₹499/year for AI assistant and extra features",
            "Daily WhatsApp reminder is included with paid plans for customers who opt in with a mobile number",
            "Prices are in Indian rupees (INR). Taxes, if applicable, will be shown at checkout",
            "Payments are processed through Razorpay using the payment methods shown at checkout",
            "Cancel renewal anytime; paid access continues until the end of the paid year",
          ]}
        />
      </Section>
      <Section title="Refunds">
        <p>
          Refund eligibility and timelines will be stated on the{" "}
          <Link
            className="font-bold text-[#2a67b8] underline underline-offset-4"
            to="/refunds"
          >
            Refunds page
          </Link>{" "}
          before payments go live.
        </p>
      </Section>
      <Section title="Operator and contact">
        <p>
          Dayvune is operated by {TODO_LEGAL_NAME}. Questions:{" "}
          {TODO_CONTACT_EMAIL}.
        </p>
      </Section>
    </PolicyPage>
  );
}

export function TermsPage() {
  return (
    <PolicyPage
      title="Terms of Service"
      intro="These placeholder terms are structured for editing before Dayvune accepts paid subscriptions."
    >
      <Section title="1. Operator and service">
        <p>
          Dayvune is operated by {TODO_LEGAL_NAME}. Dayvune provides a digital
          personal planning service at dayvune.com, including calendar, tasks,
          habits, tracking, money records, journal features and related tools.
        </p>
        <p>
          Effective date: [TODO: effective date]. Contact: {TODO_CONTACT_EMAIL}.
        </p>
      </Section>
      <Section title="2. Accounts">
        <Bullets
          items={[
            "You are responsible for keeping your sign-in credentials and devices secure.",
            "Provide accurate account information and keep it up to date.",
            "[TODO: minimum age and eligibility requirements]",
            "[TODO: account suspension and termination grounds]",
          ]}
        />
      </Section>
      <Section title="3. Free and Premium plans">
        <p>
          Plan features, prices, billing periods, taxes, renewal and
          cancellation terms are described on the{" "}
          <Link
            className="font-bold text-[#2a67b8] underline underline-offset-4"
            to="/pricing"
          >
            Pricing page
          </Link>
          . [TODO: confirm whether prices may change and how notice will be
          given.]
        </p>
      </Section>
      <Section title="4. Acceptable use">
        <Bullets
          items={[
            "Do not misuse, disrupt, reverse engineer or attempt unauthorised access to Dayvune.",
            "Do not upload unlawful content or content you do not have the right to use.",
            "[TODO: fair-use limits for AI, storage, reminders or other features]",
          ]}
        />
      </Section>
      <Section title="5. Your content">
        <p>
          You retain ownership of the content you add. [TODO: licence needed to
          store, process, display and back up your content to provide the
          service.]
        </p>
      </Section>
      <Section title="6. Health and financial information">
        <p>
          Dayvune is a personal planning and tracking tool. It does not provide
          medical, financial or other professional advice. [TODO: final
          disclaimer wording.]
        </p>
      </Section>
      <Section title="7. Availability and liability">
        <p>
          [TODO: service availability, maintenance, warranties, liability limits
          and consumer-law wording for the operating jurisdiction.]
        </p>
      </Section>
      <Section title="8. Changes and governing law">
        <p>
          [TODO: how term changes will be notified.] Governing law and dispute
          venue: [TODO: jurisdiction].
        </p>
      </Section>
    </PolicyPage>
  );
}

export function PrivacyPage() {
  return (
    <PolicyPage
      title="Privacy Policy"
      intro="This placeholder policy lists the privacy topics Dayvune must finalise before paid launch."
    >
      <Section title="1. Who operates Dayvune">
        <p>
          Dayvune is operated by {TODO_LEGAL_NAME}. Privacy contact:{" "}
          {TODO_CONTACT_EMAIL}. Effective date: [TODO: effective date].
        </p>
      </Section>
      <Section title="2. Information you provide">
        <Bullets
          items={[
            "Account and sign-in information handled through Microsoft Entra External ID.",
            "Planner content you add, such as tasks, calendar events, habits, health and food logs, money records, journal entries and photos.",
            "Support messages and contact details you send us.",
            "[TODO: payment information handled by Razorpay and what Dayvune receives]",
          ]}
        />
      </Section>
      <Section title="3. How information is used">
        <Bullets
          items={[
            "To provide, secure and improve Dayvune.",
            "To generate your Daily Auto Diary and summaries from your records.",
            "To process assistant requests and Plan My Day when you use those features.",
            "[TODO: analytics, cookies, diagnostics and marketing uses, if any]",
          ]}
        />
      </Section>
      <Section title="4. Service providers">
        <p>
          [TODO: list final processors and purposes, including Microsoft Azure,
          Microsoft Entra External ID, Azure OpenAI/Speech if enabled, Razorpay,
          email providers and analytics providers.]
        </p>
      </Section>
      <Section title="5. Retention, export and deletion">
        <p>
          Data export and full account deletion are built into Dayvune. [TODO:
          retention periods, backup deletion timeline and legal exceptions.]
        </p>
      </Section>
      <Section title="6. Your choices and rights">
        <p>
          [TODO: access, correction, export, deletion, consent withdrawal and
          grievance process under applicable law.] Contact {TODO_CONTACT_EMAIL}.
        </p>
      </Section>
      <Section title="7. Security">
        <p>
          Dayvune uses authenticated access, per-user data isolation and private
          photo storage. [TODO: final security description without overstating
          guarantees.]
        </p>
      </Section>
      <Section title="8. Children and changes">
        <p>
          [TODO: children’s privacy position.] [TODO: how privacy-policy changes
          will be notified.]
        </p>
      </Section>
    </PolicyPage>
  );
}

export function RefundsPage() {
  return (
    <PolicyPage
      title="Refunds and Cancellation"
      intro="Premium is a digital service. Final refund and cancellation terms must be confirmed here before payments go live."
    >
      <Section title="Cancel Premium anytime">
        <p>
          You may cancel Premium anytime using [TODO: exact cancellation steps].
          Cancellation stops future renewal. [TODO: state whether access
          continues until the end of the paid period.]
        </p>
      </Section>
      <Section title="Refund eligibility">
        <Bullets
          items={[
            "[TODO: refund window, if any, and when it starts]",
            "[TODO: first purchase, renewal, duplicate charge and failed activation treatment]",
            "[TODO: partial-period refunds, if any]",
            "[TODO: abuse or chargeback exceptions]",
          ]}
        />
      </Section>
      <Section title="How to request a refund">
        <p>
          Email {TODO_CONTACT_EMAIL} from your account email with [TODO:
          order/payment details required]. We will confirm the decision and
          timeline by email.
        </p>
      </Section>
      <Section title="Refund timeline and method">
        <p>
          Approved refunds are sent to the original payment method through
          Razorpay. [TODO: processing days after approval and bank-dependent
          timelines.]
        </p>
      </Section>
      <Section title="Digital delivery">
        <p>
          No physical product is shipped. Access is activated online after
          payment; see{" "}
          <Link
            className="font-bold text-[#2a67b8] underline underline-offset-4"
            to="/shipping"
          >
            Shipping / Digital delivery
          </Link>
          .
        </p>
      </Section>
    </PolicyPage>
  );
}

export function ContactPage() {
  return (
    <PolicyPage
      title="Contact"
      intro="Questions about Dayvune, billing, refunds or privacy can be sent to the contact below."
    >
      <Section title="Support">
        <p>Email: {TODO_CONTACT_EMAIL}</p>
        <p>Support hours: [TODO: support hours and time zone]</p>
        <p>Typical response time: [TODO: response-time commitment]</p>
      </Section>
      <Section title="Operator">
        <p>Dayvune is operated by {TODO_LEGAL_NAME}.</p>
        <p>Registered address: [TODO: registered address, if required]</p>
        <p>GSTIN: [TODO: GSTIN, if applicable]</p>
      </Section>
      <Section title="Billing and refunds">
        <p>
          For payment questions, include the email used for your Dayvune account
          and [TODO: payment reference details]. Please do not email card
          numbers, passwords or one-time codes.
        </p>
      </Section>
    </PolicyPage>
  );
}

export function ShippingPage() {
  return (
    <PolicyPage
      title="Shipping / Digital Delivery"
      intro="Dayvune is a digital service. No physical product is shipped."
    >
      <Section title="No physical shipping">
        <p>
          Dayvune does not ship planners, books, cards or any other physical
          goods for Free or Premium access. There are no shipping charges,
          courier timelines or delivery addresses for digital access.
        </p>
      </Section>
      <Section title="Online activation">
        <p>
          After successful payment, Premium access is activated online for the
          Dayvune account used at checkout. [TODO: expected activation time and
          what happens if activation is delayed.]
        </p>
      </Section>
      <Section title="If access does not appear">
        <p>
          Sign out and sign in again, then contact {TODO_CONTACT_EMAIL} with
          [TODO: payment reference details] if Premium access still does not
          appear.
        </p>
      </Section>
      <Section title="Refunds and cancellation">
        <p>
          See{" "}
          <Link
            className="font-bold text-[#2a67b8] underline underline-offset-4"
            to="/refunds"
          >
            Refunds and Cancellation
          </Link>{" "}
          for the final cancellation and refund terms.
        </p>
      </Section>
    </PolicyPage>
  );
}
