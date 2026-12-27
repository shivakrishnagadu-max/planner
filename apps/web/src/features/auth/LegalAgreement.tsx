import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { CONSENT_PURPOSE_INFO, LEGAL_EFFECTIVE_DATE, LEGAL_VERSION, type ConsentChoices, type ConsentPurpose } from '@lp/shared';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { Button, ErrorNote } from '@/components/ui';
import { qk } from '@/hooks/useMe';

const linkClass = 'font-semibold text-primary underline underline-offset-2 hover:text-text';

export function LegalAgreementCheckbox({
  checked,
  onChange,
  id = 'legal-agreement',
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-2 px-3 py-3 text-left text-sm leading-6 text-muted">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-label="I am 18 or older, I agree to the Dayvune Terms of Service and acknowledge the Privacy Policy"
        className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--color-primary)]"
      />
      <p>
        <label htmlFor={id} className="cursor-pointer">
          I am 18 or older and I agree to Dayvune&apos;s
        </label>{' '}
        <Link className={linkClass} to="/terms" target="_blank" rel="noreferrer">
          Terms of Service
        </Link>{' '}
        and acknowledge the{' '}
        <Link className={linkClass} to="/privacy" target="_blank" rel="noreferrer">
          Privacy Policy
        </Link>
        .
      </p>
    </div>
  );
}


export const PENDING_CONSENTS_KEY = 'lp-pending-consents';

export function rememberPendingConsents(choices: ConsentChoices) {
  try {
    const granted = Object.fromEntries(Object.entries(choices).filter(([, v]) => v));
    if (Object.keys(granted).length) sessionStorage.setItem(PENDING_CONSENTS_KEY, JSON.stringify(granted));
    else sessionStorage.removeItem(PENDING_CONSENTS_KEY);
  } catch {
    /* user can set choices in Settings after sign-in */
  }
}

export function readPendingConsents(): ConsentChoices {
  try {
    const raw = sessionStorage.getItem(PENDING_CONSENTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: ConsentChoices = {};
    for (const info of CONSENT_PURPOSE_INFO) if (parsed[info.purpose] === true) out[info.purpose] = true;
    return out;
  } catch {
    return {};
  }
}

export async function recordPendingConsents(): Promise<void> {
  const pending = readPendingConsents();
  if (!Object.keys(pending).length) return;
  await api.put('/me/consents', { consents: pending, source: 'signup' });
  try {
    sessionStorage.removeItem(PENDING_CONSENTS_KEY);
  } catch {
    /* ignore */
  }
}

/** Optional, unticked DPDP consent choices shown at sign-up. Separate from Terms acceptance. */
export function ConsentCheckboxes({
  choices,
  onChange,
}: {
  choices: ConsentChoices;
  onChange: (choices: ConsentChoices) => void;
}) {
  const toggle = (purpose: ConsentPurpose, granted: boolean) => onChange({ ...choices, [purpose]: granted });
  return (
    <fieldset className="rounded-xl border border-border bg-surface-2 px-3 py-3 text-left">
      <legend className="px-1 text-sm font-semibold">Optional privacy choices</legend>
      <p className="text-xs leading-5 text-muted">
        All are off unless you tick them. You can change or withdraw these anytime in Settings &gt; Privacy choices.
      </p>
      <div className="mt-3 space-y-3">
        {CONSENT_PURPOSE_INFO.map((info) => {
          const id = `consent-${info.purpose}`;
          return (
            <div key={info.purpose} className="flex items-start gap-3">
              <input
                id={id}
                type="checkbox"
                checked={choices[info.purpose] ?? false}
                onChange={(e) => toggle(info.purpose, e.target.checked)}
                aria-label={info.label}
                className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--color-primary)]"
              />
              <p className="text-sm leading-6">
                <label htmlFor={id} className="cursor-pointer font-semibold">{info.label}</label>
                <span className="block text-xs leading-5 text-muted">{info.description}</span>
              </p>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Blocking screen for signed-in users who have not accepted the current legal version. */
export function LegalAcceptanceGate() {
  const { signOut } = useAuth();
  const qc = useQueryClient();
  const agreedBeforeSignUp = (() => {
    try {
      return sessionStorage.getItem('lp-legal-accepted-version') === LEGAL_VERSION;
    } catch {
      return false;
    }
  })();
  const [agreed, setAgreed] = useState(agreedBeforeSignUp);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const autoTried = useRef(false);

  const accept = async () => {
    if (!agreed) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/me/legal-acceptance', { version: LEGAL_VERSION });
      await recordPendingConsents().catch(() => undefined);
      try {
        sessionStorage.removeItem('lp-legal-accepted-version');
      } catch {
        /* ignore */
      }
      await qc.invalidateQueries({ queryKey: qk.me });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  // The user already ticked the box before sign-up/Google: record it without asking twice.
  useEffect(() => {
    if (agreedBeforeSignUp && !autoTried.current) {
      autoTried.current = true;
      void accept();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <div className="card w-full max-w-md p-6">
        <ShieldCheck className="h-8 w-8 text-success" aria-hidden />
        <h1 className="mt-3 text-2xl font-extrabold">Before you continue</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Please agree to Dayvune&apos;s Terms of Service and acknowledge the Privacy Policy
          (effective {LEGAL_EFFECTIVE_DATE}) to enter your account.
        </p>
        <div className="mt-5">
          <LegalAgreementCheckbox checked={agreed} onChange={setAgreed} id="legal-gate-agreement" />
        </div>
        <div className="mt-4">
          <ErrorNote error={error} />
        </div>
        <Button type="button" size="lg" variant="gradient" className="mt-4 w-full" loading={busy} disabled={!agreed || busy} onClick={accept}>
          Agree and continue
        </Button>
        <button
          type="button"
          onClick={() => signOut()}
          className="mt-4 w-full cursor-pointer text-center text-xs font-semibold text-muted hover:text-text hover:underline"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
