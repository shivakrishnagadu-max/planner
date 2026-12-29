import { useEffect, useState } from 'react';

/** Quick loads stay quiet; only a wait you would notice gets a word. */
const SLOW_MS = 2_000;
const VERY_SLOW_MS = 8_000;

export function SlowLoadNote({ loading }: { loading: boolean }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    setStep(0);
    if (!loading) return;
    const timers = [setTimeout(() => setStep(1), SLOW_MS), setTimeout(() => setStep(2), VERY_SLOW_MS)];
    return () => timers.forEach(clearTimeout);
  }, [loading]);

  // The status element is always there so screen readers announce the text when it arrives.
  return (
    <p role="status" className={loading && step ? 'mt-1 text-sm opacity-95' : 'sr-only'}>
      {loading && step === 1 && 'Getting your day ready…'}
      {loading && step === 2 && 'Still getting your day ready. Thanks for waiting…'}
    </p>
  );
}
