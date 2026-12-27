import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { motion } from 'framer-motion';
import { LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { Button, Field, Input, ErrorNote } from '@/components/ui';
import { ThemeArt } from '@/themes/ThemeArt';
import { LEGAL_VERSION, type ConsentChoices, type ThemeId } from '@lp/shared';
import { ConsentCheckboxes, LegalAgreementCheckbox, rememberPendingConsents } from './LegalAgreement';

export function SignInPage() {
  const { signIn, signUp, signInWithProvider, mode, resetPassword } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const returnTo = (location.state as { from?: string } | null)?.from ?? '/today';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [agreed, setAgreed] = useState(false);
  const [consents, setConsents] = useState<ConsentChoices>({});
  const theme = (document.documentElement.dataset.theme ?? 'balloons') as ThemeId;

  const rememberAgreement = () => {
    try {
      sessionStorage.setItem('lp-legal-accepted-version', LEGAL_VERSION);
    } catch {
      /* the post-sign-in gate will ask again */
    }
    rememberPendingConsents(consents);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'dev' && !agreed) {
      setError(new Error('Please agree to the Terms of Service to create your account.'));
      return;
    }
    if (agreed) rememberAgreement();
    setBusy('signin');
    setError(null);
    try {
      await signIn(mode === 'dev' ? { name: name.trim(), email: email.trim() } : undefined, returnTo);
      if (mode === 'dev') navigate(returnTo, { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card w-full max-w-md overflow-hidden p-0">
        <div className="hero-gradient relative h-40">
          <ThemeArt theme={theme} className="absolute inset-0 opacity-90" />
        </div>
        <form onSubmit={submit} className="flex flex-col gap-4 p-6">
          <div>
            <h1 className="text-2xl font-extrabold">Welcome to Dayvune</h1>
            <p className="mt-1 text-sm text-muted">The planner that plans with you, like a friend.</p>
          </div>
          {mode === 'dev' ? (
            <>
              <div className="rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                Local development sign-in. Production uses Microsoft Entra External ID.
              </div>
              <Field label="Your name">{(id) => <Input id={id} required value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex" autoComplete="name" />}</Field>
              <Field label="Email">{(id) => <Input id={id} required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="alex@example.com" autoComplete="email" />}</Field>
            </>
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted">
              <ShieldCheck className="h-4 w-4 text-success" /> Sign in or create an account with email and password.
            </p>
          )}
          <LegalAgreementCheckbox checked={agreed} onChange={setAgreed} />
          <ConsentCheckboxes choices={consents} onChange={setConsents} />
          {!agreed && <p className="text-xs text-muted">Tick the box to create an account or continue with Google. Existing users can sign in and will be asked once inside.</p>}
          <ErrorNote error={error} />
          <Button type="submit" size="lg" variant="gradient" loading={busy === 'signin'} disabled={busy !== null || (mode === 'dev' && !agreed)}>
            <LogIn className="h-4 w-4" /> {mode === 'dev' ? 'Start planning' : 'Sign in'}
          </Button>
          {signUp && (
            <Button type="button" size="lg" variant="outline" loading={busy === 'signup'} disabled={busy !== null || !agreed} onClick={() => { rememberAgreement(); setBusy('signup'); setError(null); signUp(returnTo).catch((err) => { setError(err); setBusy(null); }); }}>
              <UserPlus className="h-4 w-4" /> Create account
            </Button>
          )}
          {signInWithProvider && (
            <div className="grid gap-2">
              <Button type="button" size="lg" variant="outline" loading={busy === 'google'} disabled={busy !== null || !agreed} onClick={() => { rememberAgreement(); setBusy('google'); setError(null); signInWithProvider('google', returnTo).catch((err) => { setError(err); setBusy(null); }); }}>
                Continue with Google
              </Button>
            </div>
          )}
          <Link to="/" className="text-center text-xs font-semibold text-muted hover:text-text hover:underline">
            Back to Dayvune home
          </Link>
          {resetPassword && (
            <button type="button" onClick={() => resetPassword()} className="cursor-pointer text-center text-xs font-semibold text-primary hover:underline">
              Forgot your password?
            </button>
          )}
        </form>
      </motion.div>
    </div>
  );
}
