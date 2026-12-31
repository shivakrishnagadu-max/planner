import type { ReactNode } from "react";
import { LEGAL_EFFECTIVE_DATE } from "@lp/shared";
import { Link } from "react-router";
import {
  CONTACT_EMAIL,
  OPERATOR_NAME,
  PricingCards,
  PublicShell,
} from "./PublicChrome";
import { PRICING_FAQ } from "./pricingFaq";

const EFFECTIVE_DATE = LEGAL_EFFECTIVE_DATE;
const linkClass =
  "font-bold text-[#2a67b8] underline underline-offset-4";

function PolicyPage({
  title,
  intro,
  children,
  wide = false,
}: {
  title: string;
  intro: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <PublicShell>
      <article className={`mx-auto px-4 py-12 sm:px-6 sm:py-16 lg:px-8 ${wide ? "max-w-7xl" : "max-w-4xl"}`}>
        <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-[#2a67b8]">
          Dayvune
        </p>
        <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-[#1d2944] sm:text-5xl">
          {title}
        </h1>
        <p className="mt-5 text-lg leading-8 text-[#55627f]">{intro}</p>
        <p className="mt-4 text-sm font-semibold text-[#55627f]">
          Effective date: {EFFECTIVE_DATE}
        </p>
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

function ContactEmail() {
  return (
    <a className={linkClass} href={`mailto:${CONTACT_EMAIL}`}>
      {CONTACT_EMAIL}
    </a>
  );
}

export function PricingPage() {
  return (
    <PolicyPage
      wide
      title="Pricing"
      intro="Dayvune is a digital service. Start free, choose Founding or Base for daily WhatsApp reminders when they launch, or AI Premium for AI and extra features."
    >
      <PricingCards />
      <Section title="Plans and prices">
        <Bullets
          items={[
            "Free: ₹0. Core planning features at no charge.",
            "Founding: ₹99 for one year, for the first 100 paying customers.",
            "Base: ₹299 for one year after the founding offer ends.",
            "AI Premium: ₹499 for one year, including AI assistant and extra premium features.",
            "Daily WhatsApp reminders are included with paid plans when the feature launches, for customers who opt in with a mobile number.",
            "Prices are in Indian rupees (INR). The final amount payable, including taxes if applicable, is shown at Razorpay checkout before you pay.",
          ]}
        />
      </Section>
      <Section title="Digital delivery">
        <p>
          There is no physical shipping. Paid access is usually activated
          immediately online for your Dayvune account after successful
          payment. See{" "}
          <Link className={linkClass} to="/shipping">
            Shipping / Digital delivery
          </Link>
          . If access is not active within 24 hours, contact{" "}
          <ContactEmail /> with your payment ID or order ID.
        </p>
      </Section>
      <Section title="Billing, renewal and cancellation">
        <Bullets
          items={[
            "Payments are processed through Razorpay using the payment methods shown at checkout.",
            "Paid plans run for one year from activation. There is currently no auto-renewal and no automatic debit at the end of the year.",
            "You may renew manually at any time; a manual renewal extends your plan by one year from your current expiry date.",
            "You can stop using a paid plan at any time. Because there is no auto-renewal, simply do not renew if you do not want another year. Paid access continues until the expiry date shown in Settings.",
          ]}
        />
      </Section>
      <Section title="Refunds">
        <p>
          You may request a full refund within 7 days of payment. After 7
          days, refunds are available only for duplicate charges or failed
          activation. See the{" "}
          <Link className={linkClass} to="/refunds">
            Refunds and Cancellation page
          </Link>{" "}
          for how to request a refund.
        </p>
      </Section>
      <Section title="Frequently asked questions">
        {PRICING_FAQ.map(({ q, a }) => (
          <div key={q}>
            <h3 className="font-display text-lg font-extrabold text-[#1d2944]">{q}</h3>
            <p>{a}</p>
          </div>
        ))}
      </Section>
      <Section title="Operator and contact">
        <p>
          Dayvune is operated by {OPERATOR_NAME}. Questions: <ContactEmail />.
        </p>
      </Section>
    </PolicyPage>
  );
}

export function TermsPage() {
  return (
    <PolicyPage
      title="Terms of Service"
      intro="These terms govern your use of Dayvune, a digital personal planning service. You must tick the agreement box before creating an account, and existing users must accept the current version before entering Dayvune."
    >
      <Section title="1. Operator and service">
        <p>
          Dayvune is operated by {OPERATOR_NAME} and is available at
          dayvune.com. Dayvune provides a digital personal planning service,
          including calendar, tasks, goals, habits, tracking, money records,
          journal features, reminders, AI assistance and related tools. No
          physical goods are sold or shipped.
        </p>
        <p>
          Effective date: {EFFECTIVE_DATE}. Contact: <ContactEmail />.
        </p>
      </Section>
      <Section title="2. Eligibility and accounts">
        <Bullets
          items={[
            "Dayvune does not set a minimum age to create an account. If applicable law requires a parent or legal guardian's consent for you to use Dayvune or for us to process your personal data, you must have that consent, and the consenting parent or guardian is responsible for your use of Dayvune.",
            "Provide accurate account information and keep it up to date.",
            "You are responsible for keeping your sign-in credentials and devices secure and for activity under your account. Tell us promptly at the contact email above if you suspect unauthorised access.",
            "One account is for one person. Do not share paid access or use another person's account without permission.",
            "We record the version of these terms and the Privacy Policy you accepted and the date and time of acceptance.",
          ]}
        />
      </Section>
      <Section title="3. Free and paid plans">
        <p>
          Current plans are Free (₹0), Founding (₹99 for one year, for the
          first 100 paying customers), Base (₹299 for one year) and AI
          Premium (₹499 for one year), as described on the{" "}
          <Link className={linkClass} to="/pricing">
            Pricing page
          </Link>
          . Daily WhatsApp reminders are included with paid plans when the
          feature launches, for customers who opt in with a mobile number.
          The final amount payable is shown at Razorpay checkout before you
          pay.
        </p>
        <p>
          Paid plans run for one year from activation and do not currently
          auto-renew. A manual renewal extends your plan by one year from
          your current expiry date. Paid access is usually activated
          immediately after successful payment; if it is not active within
          24 hours, contact us with your payment ID or order ID.
        </p>
        <p>
          We may change prices or plan features for future purchases. Price
          changes will not affect a year you have already paid for. We will
          give reasonable notice of material changes through the service,
          email, or an update to these pages before they take effect.
        </p>
      </Section>
      <Section title="4. Refunds and cancellation">
        <p>
          You may request a full refund within 7 days of payment. After 7
          days, refunds are available only for duplicate charges or failed
          activation. When a refund is approved, the paid plan ends. Because
          there is currently no auto-renewal, cancelling means simply not
          renewing; paid access continues until its expiry date. Full
          details are on the{" "}
          <Link className={linkClass} to="/refunds">
            Refunds and Cancellation page
          </Link>
          .
        </p>
      </Section>
      <Section title="5. Acceptable use">
        <Bullets
          items={[
            "Use Dayvune only for lawful personal planning purposes.",
            "Do not misuse, disrupt, overload, reverse engineer or attempt unauthorised access to Dayvune or other users' accounts or data.",
            "Do not upload unlawful, infringing or harmful content, or content you do not have the right to use.",
            "Do not use automated tools to scrape the service, create accounts in bulk, or circumvent plan limits, payment requirements or security controls.",
            "Fair use applies to AI requests, storage, photo uploads, reminders and other metered features. We may apply reasonable rate limits or caps, and may restrict use that is excessive, abusive or materially increases service costs beyond normal personal use.",
          ]}
        />
      </Section>
      <Section title="6. Your content">
        <p>
          You retain ownership of the content you add to Dayvune, including
          tasks, journal entries, records and photos. You grant {OPERATOR_NAME}{" "}
          a limited, non-exclusive licence to store, process, display, back
          up and transmit your content only as needed to operate, secure and
          improve the service for you, including generating summaries and
          diary entries you request. We do not claim ownership of your
          content and do not sell it.
        </p>
      </Section>
      <Section title="7. Dayvune intellectual property and copyright">
        <p>
          © 2026 Dayvune. All rights reserved. Dayvune, its name, logo,
          software, design, text, graphics, themes and other service content
          are owned by or licensed to {OPERATOR_NAME} and are protected by
          copyright, trademark and other intellectual-property laws. We give
          you a limited, personal, non-exclusive, non-transferable licence to
          use Dayvune for your own personal planning while you comply with
          these terms. No other rights are granted.
        </p>
        <Bullets
          items={[
            "Do not copy, reproduce, distribute, sell, rent, modify, create derivative works from, or commercially exploit Dayvune or its content except as expressly allowed by these terms or applicable law.",
            "Do not remove copyright, trademark or other proprietary notices, and do not use the Dayvune name or logo in a way that suggests endorsement or affiliation without written permission.",
            "Third-party software, fonts, icons and data used in Dayvune remain subject to their own licences and attribution requirements. Starter food data is attributed in the service to its sources, including the Indian Nutrient Databank (INDB) and USDA FoodData Central.",
            "If you send feedback or suggestions, you allow us to use them to improve Dayvune without payment or restriction, while you retain any rights you already have in that feedback.",
            "Subject to these terms and third-party rights, you may use AI-generated summaries and diary text created for your account for your personal purposes. AI output may not be unique and may resemble output generated for others.",
          ]}
        />
        <p>
          Copyright complaints: if you believe content in Dayvune infringes
          your copyright, email <ContactEmail /> with your contact details,
          identification of the work and the allegedly infringing material,
          where it appears, and a statement that you believe in good faith
          that the use is not authorised. We may remove or disable access to
          material and may suspend or terminate repeat infringers.
        </p>
      </Section>
      <Section title="8. AI, health and financial information">
        <p>
          Dayvune is a personal planning and tracking tool. AI features,
          summaries, reminders and tracking views are for general information
          and personal organisation only. They are not medical, mental-health,
          financial, tax, legal or other professional advice, and AI output
          may be incomplete or incorrect. Always verify important information
          and consult a qualified professional for medical, financial or other
          professional decisions. Do not rely on Dayvune for emergencies or
          time-critical medication, health or payment decisions.
        </p>
      </Section>
      <Section title="9. Features and consent">
        <p>
          By ticking the sign-up checkbox and accepting these Terms and the Privacy Policy, you
          also consent to, and turn on by default, every Privacy choice described in the Privacy
          Policy: AI assistant, Plan My Day and food estimates; AI Auto Diary and diary
          summaries, including the nightly job; voice dictation; WhatsApp reminders when
          launched and after you provide a mobile number and complete reminder setup; product
          analytics; and marketing messages. Accepting a new version of these Terms likewise
          turns these choices on again. Product analytics (aggregate feature-usage information
          used to understand and improve Dayvune) and marketing messages about Dayvune are
          always on for every account: there is no Settings switch to turn analytics or
          marketing off while you use Dayvune, and if you do not agree, do not use Dayvune, or
          delete your account. The other choices can be withdrawn anytime in Settings &gt;
          Privacy choices; withdrawal stops that optional processing going forward and does not
          affect your account or plan. Essential account, payment, security and service
          messages are separate.
        </p>
      </Section>

      <Section title="10. Suspension and termination">
        <p>
          We may suspend or terminate access, with notice where reasonably
          practicable, if you materially breach these terms, misuse the
          service, engage in fraud or payment abuse, fail to pay amounts due,
          or if continued access would create a security, legal or operational
          risk. You may stop using Dayvune at any time and may export your
          data or delete your account from within the service. Export first if
          you want a copy: deleting your account permanently deletes your
          planner content and ends any paid access, subject to the Refunds
          and Cancellation policy. Sections that
          by their nature should survive termination, including content
          ownership, liability limits and governing law, will continue to
          apply.
        </p>
      </Section>
      <Section title="11. Data protection and security">
        <p>
          We handle personal information as described in our{" "}
          <Link className={linkClass} to="/privacy">
            Privacy Policy
          </Link>
          . We use reasonable administrative, technical and organisational
          safeguards designed to protect account and planner data against
          unauthorised access, loss, misuse or disclosure, including
          authenticated access, per-user data isolation, private photo
          storage and encrypted connections. No online service can guarantee
          absolute security. You are responsible for keeping your sign-in
          credentials and devices secure and for promptly telling us if you
          suspect unauthorised access.
        </p>
        <p>
          If we become aware of a personal-data breach affecting your
          account, we will investigate, take reasonable steps to contain and
          remediate it, and notify affected users and regulators where
          required by applicable law. Nothing in these terms limits rights
          or liability that cannot be limited under applicable consumer,
          data-protection or other law.
        </p>
      </Section>
      <Section title="12. Availability and liability">
        <p>
          We work to keep Dayvune available and reliable, but the service is
          provided on an “as available” basis. Maintenance, updates, network
          issues and third-party outages may cause interruptions. To the
          maximum extent permitted by applicable law, {OPERATOR_NAME} is not
          liable for indirect, incidental or consequential loss, or for loss
          of data, profits or goodwill arising from use of the service.
          Nothing in these terms limits liability that cannot be limited
          under applicable consumer or other law, and your statutory rights
          remain unaffected. Where liability cannot be excluded but can be
          limited, our total liability for a claim relating to a paid plan is
          limited to the amount you paid for that plan in the 12 months
          before the claim arose.
        </p>
      </Section>
      <Section title="13. Changes and governing law">
        <p>
          We may update these terms from time to time. Material changes will
          be notified through the service, by email, or by updating the
          effective date on this page, and will apply from the stated
          effective date. Continued use after that date means you accept the
          updated terms. These terms are governed by the laws of India, and
          disputes will be subject to the jurisdiction of the competent
          courts in India, without affecting any consumer rights you have
          under applicable law.
        </p>
      </Section>
    </PolicyPage>
  );
}

export function PrivacyPage() {
  return (
    <PolicyPage
      title="Privacy Policy"
      intro="This policy explains what information Dayvune collects, how it is used, who processes it, and the choices you have."
    >
      <Section title="1. Who operates Dayvune">
        <p>
          Dayvune is operated by {OPERATOR_NAME}. Privacy contact and
          grievance contact: <ContactEmail />. Effective date:{" "}
          {EFFECTIVE_DATE}.
        </p>
      </Section>
      <Section title="2. Information we collect">
        <Bullets
          items={[
            "Account and profile information, such as your name, email address and sign-in identifiers, handled through Microsoft Entra External ID and, if you choose it, Google sign-in.",
            "Planner content you add, such as tasks, calendar events, goals, habits, mood, sleep, water, food and health logs, money records, journal entries, notes and photos.",
            "Reminder preferences, including a mobile number and opt-in choices if you enable WhatsApp reminders when that feature launches.",
            "Device, diagnostic and usage information needed to operate and secure the service, such as browser or device type, timestamps, error logs and feature-usage records.",
            "Support messages and contact details you send us.",
            "Legal acceptance and consent records: the Terms/Privacy version you accepted, each optional consent choice, its version, source and grant/withdrawal times.",
            "Links you save to try, including the URL, title, thumbnail and your notes. To create a preview, Dayvune may request public preview information from the linked site or its oEmbed provider.",
            "Payment status information from Razorpay, such as plan, amount, order ID, payment ID, payment status and expiry date. Dayvune does not receive or store your full card number, UPI PIN, net-banking credentials or other payment credentials; those are handled by Razorpay and your payment provider.",
          ]}
        />
      </Section>
      <Section title="3. How information is used">
        <Bullets
          items={[
            "To provide, secure, maintain and improve Dayvune and your account.",
            "To show your plans, records, summaries and Daily Auto Diary generated from your own records.",
            "To process AI assistant, Plan My Day, AI diary and voice requests when the consent for that purpose is on. Accepting the Terms at sign-up turns these consents on by default; you can withdraw any of them in Settings > Privacy choices.",
            "To activate and manage paid plans, prevent duplicate or fraudulent payments, and handle refunds.",
            "To send service messages you request or that are necessary for your account, such as sign-in, payment, renewal, security and reminder messages.",
            "To diagnose errors, prevent abuse, and understand aggregate feature usage so the service can be improved. We do not sell your personal information or planner content, and we do not use your journal or planner content for advertising.",
          ]}
        />
      </Section>
      <Section title="4. Service providers">
        <p>
          We use trusted service providers only as needed to run Dayvune:
        </p>
        <Bullets
          items={[
            "Microsoft Azure for hosting, databases, storage, diagnostics and related infrastructure.",
            "Microsoft Entra External ID for account sign-in and identity management.",
            "Google for sign-in, only if you choose Continue with Google.",
            "Razorpay for payment processing, receipts and refunds.",
            "Azure OpenAI when AI assistant or AI diary consent is on, and Azure Speech when voice consent is on, to process the request you submit. These consents are turned on by default when you accept the Terms at sign-up and can be withdrawn in Settings > Privacy choices.",
            "Your browser vendor (for example Google, Microsoft or Apple, depending on your browser) if browser speech recognition is used for voice dictation; audio may be sent to that vendor for processing. Voice dictation only runs while voice consent is on.",
            "Meta WhatsApp Business Platform for WhatsApp reminders, to deliver those reminders to the mobile number you provide and set up for reminders. WhatsApp consent is turned on by default when you accept the Terms at sign-up; a mobile number and reminder setup are still required, and you can withdraw consent in Settings > Privacy choices or reply STOP.",
            "Resend, when transactional plan emails are enabled, to send payment, renewal and expiry emails to your account email.",
            "Google Fonts, to load the fonts used by the website; this may send your IP address and browser information to Google.",
            "Google (Google Analytics 4), to understand how visitors use our public website — for example, which pages are visited and whether sign-up and checkout flows complete. We do not send Google Analytics the contents of your planner, journal, habits, or money records, or your email address as an analytics event parameter.",
            "Microsoft (Microsoft Clarity), only when enabled and only on our public website pages, to understand how visitors interact with those pages using heatmaps and session recordings with text masking enabled. Clarity is not enabled inside the signed-in Dayvune app, and we do not use it to record your planner, journal, habits, or money records.",
          ]}
        />
        <p>
          When you use Azure OpenAI features, the content needed for that
          request is processed by Microsoft Azure. Microsoft states that
          Azure OpenAI prompts and completions are not used to train
          foundation models without permission. Some service providers may
          process information outside India, subject to applicable law and
          their privacy and security commitments.
        </p>
        <p>
          These providers process information under their own terms and
          privacy commitments. We may also disclose information where required
          by law, to protect users or the service, or as part of a business
          transfer subject to this policy.
        </p>
      </Section>
      <Section title="5. Cookies and browser storage">
        <p>
          Dayvune does not currently use advertising cookies. Google
          Analytics (and Microsoft Clarity on public pages, when enabled)
          use cookies and similar technologies for the analytics purposes
          described above; you can control cookies through your browser
          settings and, for Google Analytics, Google's Analytics opt-out
          tools. Blocking analytics cookies does not prevent you from using
          Dayvune. We use browser
          local and session storage for essential functions such as sign-in,
          your theme and timezone preferences, focus-timer state and legal
          acceptance. Microsoft Entra, Google, Razorpay and other service
          providers may set their own cookies or similar technologies when
          you use their sign-in, font, payment or related services. You can
          clear browser storage in your browser settings, but some features
          may stop working or ask you to sign in or accept the current terms
          again.
        </p>
      </Section>
      <Section title="6. Consent choices">
        <p>
          When you tick the sign-up checkbox and accept the Terms of Service and this Privacy
          Policy, you also consent to, and turn on by default, all of these Privacy choices:
          AI assistant, Plan My Day and food estimates (Azure OpenAI); AI Auto Diary and
          diary summaries including the nightly job (Azure OpenAI); voice dictation
          (Azure Speech or your browser vendor); WhatsApp reminders (Meta, when launched
          and after you provide a mobile number and complete reminder setup); product
          analytics; and marketing messages. Accepting a new version of the Terms and this
          policy likewise turns these choices on again. Product analytics (aggregate
          feature-usage information) and marketing messages about Dayvune are always on for
          every account under the Terms of Service, and there is no Settings switch to turn
          them off while you use Dayvune. In Settings &gt; Privacy choices you can withdraw
          or re-grant each of the other choices separately. Withdrawing one of those choices
          stops that optional processing going forward and does not affect processing already
          done. We record each choice, its version, source and time as consent evidence.
          Essential account, payment, security and service processing is separate and
          continues as described in this policy.
        </p>
      </Section>
      <Section title="7. Retention, export and deletion">
        <p>
          We keep your account and planner content while your account is
          active so the service works for you. Data export and full account
          deletion are built into Dayvune. When you delete your account, we
          delete or anonymise your planner content from active systems,
          subject to limited retention needed for legal, tax, payment,
          security or dispute records and to removal from backups in the
          ordinary backup cycle. Payment and transaction records may be kept
          for as long as required for accounting, tax and fraud-prevention
          purposes. Read notifications are purged after 180 days; AI usage and
          plan-email event records are purged after 13 months. Export includes
          a photo manifest with short-lived download links. After deletion,
          the same sign-in cannot silently recreate an account; contact us if
          you want to return.
        </p>
      </Section>
      <Section title="8. Your choices and rights">
        <p>
          You can access and correct much of your information in Dayvune,
          export your data, delete your account, and withdraw reminder
          opt-ins at any time. Subject to applicable law, you may also
          request access, correction, completion, updating, erasure,
          restriction, or withdrawal of consent for your personal
          information, nominate another person to exercise your rights where
          applicable law allows, and raise a privacy grievance, by emailing <ContactEmail /> from your account email.
          We will acknowledge privacy and consumer grievances within
          48 hours and aim to resolve them within one month, or within any
          shorter period required by applicable law. Product analytics and
          marketing messages cannot be switched off in Settings while you use
          Dayvune (see section 6); this does not limit any right you have
          under applicable law. Withdrawing consent for processing that is
          essential to the service may mean we can no longer provide some or
          all of Dayvune to you.
        </p>
      </Section>
      <Section title="9. Security and incidents">
        <p>
          Dayvune uses authenticated access through Microsoft Entra External
          ID and, if you choose it, Google sign-in, together with per-user
          data isolation, private photo storage, encrypted connections,
          access controls and backups. Payment credentials are handled by
          Razorpay; Dayvune does not store full card numbers, UPI PINs or
          net-banking credentials. We limit service-provider access to what
          is needed to operate Dayvune.
        </p>
        <p>
          No method of transmission or storage is completely secure, and no
          online service can guarantee absolute security. Please keep your
          sign-in credentials and devices secure and contact{" "}
          <ContactEmail /> promptly if you suspect unauthorised access. If
          we become aware of a personal-data breach, we will assess and
          contain it, keep records, and notify affected users and the Data
          Protection Board or other regulators where required by applicable
          law, with information about the nature of the breach, likely
          consequences, measures taken and steps users can take.
        </p>
      </Section>
      <Section title="10. Children">
        <p>
          Dayvune does not set a minimum age to create an account. Where
          applicable law requires verifiable parent or legal-guardian consent
          before we process a child's personal data, that consent must be
          given. If you believe a child has provided personal information
          without appropriate consent, contact <ContactEmail /> and we will
          review and delete it where required. Dayvune does not use
          children's personal information for targeted advertising.
        </p>
      </Section>
      <Section title="11. Changes to this policy">
        <p>
          We may update this policy as the service changes. Material changes
          will be notified through the service, by email, or by updating the
          effective date on this page. Continued use after the effective date
          means the updated policy applies to your use from that date.
        </p>
      </Section>
    </PolicyPage>
  );
}

export function RefundsPage() {
  return (
    <PolicyPage
      title="Refunds and Cancellation"
      intro="Dayvune paid plans are digital services. This page explains the 7-day refund policy, cancellation, and how approved refunds are paid."
    >
      <Section title="Cancellation">
        <p>
          Paid plans do not currently auto-renew, so there is no automatic
          debit to cancel. To cancel, simply do not renew: your paid access
          continues until the expiry date shown in Settings, and then your
          account returns to the Free plan. You may renew manually at any
          time, and a manual renewal extends your plan by one year from your
          current expiry date. If a refund is approved, the paid plan ends
          when the refund is processed.
        </p>
      </Section>
      <Section title="Refund eligibility">
        <Bullets
          items={[
            "Full refund: request a refund within 7 days of payment and we will refund the full amount paid for that plan, no questions asked.",
            "After 7 days: no refund, except for a duplicate charge for the same purchase or a payment that succeeded but did not activate your plan.",
            "Duplicate charges and failed activation: contact us whenever you notice them; if verified, the duplicate or unactivated payment will be refunded in full.",
            "The 7-day window starts on the date and time of the successful payment shown by Razorpay.",
            "Refunds are not available for a plan that has already been refunded, or where we reasonably determine the request involves fraud, payment abuse or a chargeback for a payment already refunded.",
            "Partial-period refunds are not offered after the 7-day window; access instead continues until expiry unless a refund exception above applies.",
          ]}
        />
      </Section>
      <Section title="How to request a refund">
        <p>
          Email <ContactEmail /> from your Dayvune account email with the
          subject “Refund request”, and include your Razorpay payment ID
          and/or order ID, the plan purchased, and the payment date. Please
          do not email card numbers, UPI PINs, passwords or one-time codes.
          We will confirm the decision by email, normally within 2 business
          days during support hours (Monday to Saturday, 10am–6pm IST).
        </p>
      </Section>
      <Section title="Refund timeline and method">
        <p>
          Approved refunds are sent to the original payment method through
          Razorpay. Once approved and initiated, refunds typically reach the
          original payment method within 5–7 business days, depending on
          Razorpay, your bank or your payment provider. Your paid plan ends
          when the refund is processed.
        </p>
      </Section>
      <Section title="Digital delivery">
        <p>
          No physical product is shipped. Paid access is usually activated
          immediately online after successful payment; see{" "}
          <Link className={linkClass} to="/shipping">
            Shipping / Digital delivery
          </Link>
          . If access is not active within 24 hours, contact{" "}
          <ContactEmail /> with your payment ID or order ID.
        </p>
      </Section>
    </PolicyPage>
  );
}

export function ContactPage() {
  return (
    <PolicyPage
      title="Contact"
      intro="Questions about Dayvune, billing, refunds, privacy or your account can be sent to the contact below."
    >
      <Section title="Support">
        <p>
          Email: <ContactEmail />
        </p>
        <p>
          Already use Dayvune?{" "}
          <Link className={linkClass} to="/support">
            Open Help &amp; support in the app
          </Link>{" "}
          to write to us and read our replies there.
        </p>
        <p>Support hours: Monday to Saturday, 10am–6pm IST.</p>
        <p>Typical response time: within 2 business days.</p>
      </Section>
      <Section title="Operator">
        <p>
          Dayvune is operated by {OPERATOR_NAME} and is provided as a digital
          service at dayvune.com. No physical goods are sold or shipped.
        </p>
      </Section>
      <Section title="Billing and refunds">
        <p>
          For payment or refund questions, email from your Dayvune account
          email and include your Razorpay payment ID and/or order ID, the
          plan purchased and the payment date. Refund requests within 7 days
          of payment are eligible for a full refund; see the{" "}
          <Link className={linkClass} to="/refunds">
            Refunds and Cancellation page
          </Link>
          . Please do not email card numbers, UPI PINs, passwords or
          one-time codes.
        </p>
      </Section>
      <Section title="Privacy and grievances">
        <p>
          For privacy requests or consumer grievances, email <ContactEmail />{" "}
          from your account email describing your request. We acknowledge
          grievances within 48 hours and aim to resolve them within one
          month. See the{" "}
          <Link className={linkClass} to="/privacy">
            Privacy Policy
          </Link>{" "}
          for how information is collected and used.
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
          goods for Free or paid access. There are no shipping charges,
          courier timelines or delivery addresses for digital access.
        </p>
      </Section>
      <Section title="Online activation">
        <p>
          After successful payment through Razorpay, access is activated
          online, usually immediately, for the Dayvune account used at
          checkout and remains active until the expiry date shown in
          Settings. Paid plans do not currently auto-renew; a manual renewal
          extends your plan by one year from your current expiry date.
        </p>
      </Section>
      <Section title="If access does not appear">
        <p>
          Refresh Settings, or sign out and sign in again. If paid access is
          still not active within 24 hours of a successful payment, contact{" "}
          <ContactEmail /> from your account email with your Razorpay payment
          ID and/or order ID, the plan purchased and the payment date. A
          verified failed activation is eligible for a full refund under the{" "}
          <Link className={linkClass} to="/refunds">
            Refunds and Cancellation policy
          </Link>
          .
        </p>
      </Section>
      <Section title="Refunds and cancellation">
        <p>
          You may request a full refund within 7 days of payment. After 7
          days, refunds are available only for duplicate charges or failed
          activation. See{" "}
          <Link className={linkClass} to="/refunds">
            Refunds and Cancellation
          </Link>{" "}
          for full details.
        </p>
      </Section>
    </PolicyPage>
  );
}
