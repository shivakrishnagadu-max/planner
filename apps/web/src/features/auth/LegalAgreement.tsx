import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { LEGAL_EFFECTIVE_DATE, LEGAL_VERSION } from '@lp/shared';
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
