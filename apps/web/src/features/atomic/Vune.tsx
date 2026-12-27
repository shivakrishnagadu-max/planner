import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useParty } from './local';

/** Vune in a pose: plain, holding a clipboard, or in sunglasses with a thumbs-up. */
export function VunePose({ pose = 'plain', size }: { pose?: 'plain' | 'clipboard' | 'cool'; size: number }) {
  return (
    <span className="relative inline-block" style={{ width: size, height: size }} aria-hidden>
      <img src="/mascot.svg" alt="" className="h-full w-full" />
      {pose !== 'plain' && (
        <svg viewBox="0 0 512 512" className="absolute inset-0 h-full w-full">
          {pose === 'clipboard' ? (
            <g transform="translate(178 232) scale(4.4)">
              <rect x="2" y="5" width="38" height="43" rx="5" fill="#8B5E34" />
              <rect x="6" y="10" width="30" height="34" rx="2" fill="#FFFDF7" />
              <rect x="13" y="1" width="16" height="9" rx="3" fill="#1E293B" />
              <path d="m10 19 2 2 4-4M10 29l2 2 4-4" stroke="#7C3AED" strokeWidth="2.2" fill="none" strokeLinecap="round" />
              <path d="M20 19h12M20 29h12M12 38h18" stroke="#C4B5FD" strokeWidth="2.4" strokeLinecap="round" />
            </g>
          ) : (
            <>
              <path d="M170 168H342" stroke="#1E293B" strokeWidth="12" />
              <path d="M172 164h72v18q-6 34-36 34t-36-34ZM268 164h72v18q-6 34-36 34t-36-34Z" fill="#1E293B" />
              <path d="m188 176 18 0-10 20Z" fill="#fff" opacity=".45" />
              <path d="M372 300q-4-34 14-58q18-2 14 22l-3 18h34q14 0 12 14l-6 34q-3 12-16 12h-34Z" fill="#B45CFA" stroke="#341F47" strokeWidth="6" strokeLinejoin="round" />
            </>
          )}
        </svg>
      )}
    </span>
  );
}

const C = ['#FCD34D', '#A78BFA', '#F59E0B', '#7C3AED'];
/** Vune's two short celebrations. They never block taps. */
export function VuneParty() {
  const p = useParty();
  const reduce = useReducedMotion();
  return (
    <div className="pointer-events-none fixed inset-0 z-[70] overflow-hidden" aria-live="polite">
      <AnimatePresence>
        {p?.kind === 'started' && (
          <motion.div key={p.id} className="absolute inset-0 grid place-items-center" exit={{ opacity: 0 }}>
            <motion.div
              className="relative text-center"
              initial={reduce ? false : { scale: 0.6, opacity: 0 }}
              animate={{ scale: [null, 1.08, 1], opacity: 1 }}
              transition={{ duration: 0.5, ease: 'easeOut' }}
            >
              {!reduce &&
                Array.from({ length: 12 }, (_, i) => (
                  <motion.svg
                    key={i}
                    viewBox="0 0 20 20"
                    className="absolute left-1/2 top-[42%] -ml-2.5 h-5 w-5"
                    initial={{ x: 0, y: 0, opacity: 1 }}
                    animate={{
                      x: Math.cos((i / 12) * 6.28) * 140,
                      y: Math.sin((i / 12) * 6.28) * 120,
                      opacity: 0,
                      rotate: 90,
                    }}
                    transition={{ duration: 1.1, ease: 'easeOut' }}
                  >
                    <path d="M10 0 12.5 7.5 20 10 12.5 12.5 10 20 7.5 12.5 0 10 7.5 7.5Z" fill={C[i % 4]} />
                  </motion.svg>
                ))}
              <VunePose size={190} />
              <p className="rounded-full bg-surface px-5 py-2 font-display text-xl font-extrabold shadow-xl">{p.line}</p>
            </motion.div>
          </motion.div>
        )}
        {p?.kind === 'bounced' && (
          <motion.div
            key={p.id}
            className="absolute bottom-40 right-0 flex items-center"
            initial={reduce ? false : { x: '110%' }}
            animate={{ x: 0 }}
            exit={{ x: '60%', opacity: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
          >
            <p className="-mr-3 max-w-52 rounded-3xl bg-[#1E293B] px-4 py-2.5 font-display font-bold text-white shadow-xl">{p.line}</p>
            <VunePose pose="cool" size={150} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
