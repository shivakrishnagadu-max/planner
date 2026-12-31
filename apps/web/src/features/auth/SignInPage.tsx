import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { motion } from 'framer-motion';
import { LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { Button, Field, Input, ErrorNote } from '@/components/ui';
import { ThemeArt } from '@/themes/ThemeArt';
import { resolveTheme } from '@/themes/themes';
import { VunePose } from '@/features/atomic/Vune';
import { LEGAL_VERSION } from '@lp/shared';
import { LegalAgreementCheckbox } from './LegalAgreement';

export function SignInPage() {
  const { signIn, signUp, signInWithProvider, mode, resetPassword, authError } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const returnTo = (location.state as { from?: string } | null)?.from ?? '/today';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [agreed, setAgreed] = useState(false);
  // The agreement checkbox is for sign-up only: hidden on the sign-in view and
  // revealed when the user chooses Sign up (local dev sign-in creates the user,
  // so it keeps the box). Choosing Sign up switches to a proper sign-up view:
  // the Sign in button and Forgot password disappear so the screen does not
  // present itself as sign-in again. Existing users sign in without the box;
  // anyone who has not accepted the current legal version is asked once
  // inside by the legal gate.
  const [signUpMode, setSignUpMode] = useState(false);
  const showAgreement = mode === 'dev' || signUpMode;
  const theme = resolveTheme(document.documentElement.dataset.theme);

  const rememberAgreement = () => {
    try {
      sessionStorage.setItem('lp-legal-accepted-version', LEGAL_VERSION);
    } catch {
      /* the post-sign-in gate will ask again */
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'dev' && !agreed) {
      setError(new Error('Please agree to the Terms of Service to sign up.'));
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
    <div className="min-h-dvh w-full">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card flex min-h-dvh w-full flex-col overflow-hidden rounded-none border-0 p-0">
        {/* Front image from the logged-in UI: the selected theme's art (dashboard hero),
            Vune with clipboard (Today page) and the sidebar logo lockup. */}
        <div className="hero-gradient relative h-[36dvh] max-h-80 min-h-44 shrink-0 overflow-hidden">
          <ThemeArt theme={theme} className="absolute inset-0 opacity-90" />
          <div className="absolute left-5 top-5 flex items-center gap-2.5 text-white [text-shadow:0_1px_3px_rgba(0,0,0,.3)]">
            <img src="/mascot.svg" alt="Vune, the Dayvune bird" width={44} height={44} className="h-11 w-11 rounded-full bg-white object-contain shadow-md" />
            <div className="leading-tight">
              <p className="font-display text-[15px] font-extrabold">Dayvune</p>
              <p className="text-[11px] font-semibold text-white/85">planned day by day</p>
            </div>
          </div>
          <motion.div
            aria-hidden
            className="absolute -bottom-3 right-3 drop-shadow-xl"
            animate={{ y: [0, -5, 0] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
          >
            <VunePose pose="clipboard" size={118} />
          </motion.div>
          <div aria-hidden className="absolute bottom-4 left-5 flex flex-wrap gap-1.5 pr-32">
            {['Today', 'Plan', 'Track', 'Money', 'Journal'].map((label) => (
              <span key={label} className="rounded-full bg-black/15 px-2 py-0.5 text-[11px] font-semibold text-white">
                {label}
              </span>
            ))}
          </div>
        </div>
        <form onSubmit={submit} className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div>
            <h1 className="text-2xl font-extrabold">{signUpMode ? 'Create your Dayvune account' : 'Welcome to Dayvune'}</h1>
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
              <ShieldCheck className="h-4 w-4 text-success" /> {signUpMode ? 'Sign up with email and password.' : 'Sign in or sign up with email and password.'}
            </p>
          )}
          {showAgreement && <LegalAgreementCheckbox checked={agreed} onChange={setAgreed} />}
          {showAgreement && !agreed && <p className="text-xs text-muted">Tick the box to continue with sign up.</p>}
          <ErrorNote error={error ?? (authError ? new Error(authError) : null)} />
          {!signUpMode && (
            <Button type="submit" size="lg" variant="gradient" className="rounded-full shadow-lg" loading={busy === 'signin'} disabled={busy !== null || (mode === 'dev' && !agreed)}>
              <LogIn className="h-4 w-4" /> {mode === 'dev' ? 'Start planning' : 'Sign in'}
            </Button>
          )}
          {signUp && (
            <Button type="button" size="lg" variant={signUpMode ? 'gradient' : 'soft'} className={signUpMode ? 'rounded-full shadow-lg' : 'rounded-full'} loading={busy === 'signup'} disabled={busy !== null || (signUpMode && !agreed)} onClick={() => { if (!signUpMode) { setSignUpMode(true); return; } rememberAgreement(); setBusy('signup'); setError(null); signUp(returnTo).catch((err) => { setError(err); setBusy(null); }); }}>
              <UserPlus className="h-4 w-4" /> Sign up
            </Button>
          )}
          {signInWithProvider && (
            <div className="grid gap-2">
              <Button type="button" size="lg" variant="outline" className="rounded-full bg-surface/90 shadow-sm backdrop-blur" loading={busy === 'google'} disabled={busy !== null} onClick={() => { if (agreed) rememberAgreement(); setBusy('google'); setError(null); signInWithProvider('google', returnTo).catch((err) => { setError(err); setBusy(null); }); }}>
                Continue with Google
              </Button>
            </div>
          )}
          <Link to="/" className="text-center text-xs font-semibold text-muted hover:text-text hover:underline">
            Back to Dayvune home
          </Link>
          {signUpMode && (
            <button type="button" onClick={() => { setSignUpMode(false); setAgreed(false); setError(null); }} className="cursor-pointer text-center text-xs font-semibold text-primary hover:underline">
              Already have an account? Sign in
            </button>
          )}
          {resetPassword && !signUpMode && (
            <button type="button" onClick={() => resetPassword()} className="cursor-pointer text-center text-xs font-semibold text-primary hover:underline">
              Forgot your password?
            </button>
          )}
        </form>
      </motion.div>
    </div>
  );
}
