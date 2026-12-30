import { useEffect, useRef, useState } from 'react';

const EVENT = 'dayvune:vune-celebrate';

/** Fire the Vune clapping celebration (task done, habit lit). Non-blocking. */
export function celebrateVune(label = 'Done!') {
  window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: label }));
}

/** Mounted once in AppShell. Vune pops up bottom-centre, bobs/claps ~1.4s, fades. */
export function VuneCelebration() {
  const [label, setLabel] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const onCelebrate = (e: Event) => {
      setLabel((e as CustomEvent<string>).detail || 'Done!');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setLabel(null), 1400);
    };
    window.addEventListener(EVENT, onCelebrate);
    return () => {
      window.removeEventListener(EVENT, onCelebrate);
      window.clearTimeout(timer.current);
    };
  }, []);
  if (!label) return null;
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-[90] flex justify-center sm:bottom-10">
      <div className="vune-celebrate flex flex-col items-center">
        <span aria-hidden className="vune-sparkles text-lg leading-none text-[#F59E0B]">✦ ✦ ✦</span>
        <img src="/mascot.svg" alt="" className="vune-clap h-24 w-24 object-contain drop-shadow-lg" />
        <span className="mt-1 rounded-full bg-primary px-3 py-1 text-sm font-semibold text-white shadow">{label}</span>
      </div>
    </div>
  );
}
