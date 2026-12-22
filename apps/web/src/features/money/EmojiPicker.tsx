import { useEffect, useRef, useState } from 'react';
import { SmilePlus } from 'lucide-react';
import { Input } from '@/components/ui';
import { cn } from '@/lib/cn';

/** Common spending emojis, so a tag gets one with a tap (no emoji keyboard needed). */
const EMOJIS = [
  '🍔', '🍕', '☕', '🛒', '🥦', '🍎', '🍺', '🍰',
  '🚕', '🚌', '🚗', '⛽', '✈️', '🏨', '🏠', '💡',
  '💧', '📱', '🌐', '📺', '🎬', '🎮', '🎵', '🎟️',
  '👕', '👗', '👟', '👜', '💄', '💇', '🛍️', '💍',
  '💊', '🏥', '🏋️', '🧘', '🧸', '🎒', '🎓', '📚',
  '🐶', '🎁', '🎉', '🙏', '🛠️', '🧾', '💳', '🏦',
  '💰', '📈', '❤️', '✨',
];

const HINTS: [RegExp, string][] = [
  [/cloth|dress|shirt|fashion|apparel|wear/i, '👕'],
  [/shoe|sneaker|footwear/i, '👟'],
  [/coffee|tea|cafe/i, '☕'],
  [/grocer|vegetable|supermarket|kirana/i, '🛒'],
  [/food|eat|restaurant|dining|lunch|dinner|swiggy|zomato/i, '🍔'],
  [/cab|taxi|uber|ola|transport|commute|metro|bus/i, '🚕'],
  [/fuel|petrol|diesel/i, '⛽'],
  [/\bcar\b|bike/i, '🚗'],
  [/flight|trip|holiday|vacation|travel/i, '✈️'],
  [/rent|home|house/i, '🏠'],
  [/electric|power|utilit/i, '💡'],
  [/water/i, '💧'],
  [/phone|mobile|recharge/i, '📱'],
  [/internet|wifi|broadband/i, '🌐'],
  [/subscri|netflix|ott|\btv\b/i, '📺'],
  [/movie|cinema|fun|entertain/i, '🎬'],
  [/game/i, '🎮'],
  [/music|spotify/i, '🎵'],
  [/beauty|makeup|salon|hair|groom/i, '💇'],
  [/health|medic|doctor|pharma|hospital/i, '💊'],
  [/gym|fitness|sport/i, '🏋️'],
  [/yoga|meditat/i, '🧘'],
  [/kid|baby|child|toy/i, '🧸'],
  [/school|fee|tuition|course|educat|college/i, '🎓'],
  [/book/i, '📚'],
  [/pet|dog|cat/i, '🐶'],
  [/gift|present/i, '🎁'],
  [/party|celebrat|wedding/i, '🎉'],
  [/repair|maint|tool/i, '🛠️'],
  [/emi|loan|bank/i, '🏦'],
  [/invest|sip|stock|mutual/i, '📈'],
  [/donat|charity|temple/i, '🙏'],
  [/shop/i, '🛍️'],
  [/bill/i, '🧾'],
  [/saving/i, '💰'],
];

/** An emoji that fits the tag name, if any keyword matches. */
export const suggestEmoji = (name: string) => HINTS.find(([re]) => re.test(name))?.[1] ?? null;

export function EmojiPicker({ value, onChange, name = '' }: { value: string; onChange: (emoji: string) => void; name?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', down);
    return () => document.removeEventListener('pointerdown', down);
  }, [open]);
  const suggested = suggestEmoji(name);
  const list = suggested ? [suggested, ...EMOJIS.filter((e) => e !== suggested)] : EMOJIS;
  const pick = (e: string) => {
    onChange(e);
    setOpen(false);
  };
  return (
    <div
      ref={ref}
      className="relative shrink-0"
      onKeyDown={(e) => {
        // Close just the picker, not the dialog around it.
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        aria-label={value ? `Tag emoji ${value} — change it` : 'Pick an emoji'}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
        className={cn('grid h-10 w-14 cursor-pointer place-items-center rounded-xl border bg-surface text-xl transition hover:border-primary', open ? 'border-primary' : 'border-border')}
      >
        {value ? <span>{value}</span> : <SmilePlus className="h-5 w-5 text-muted" />}
      </button>
      {open && (
        <div role="dialog" aria-label="Pick an emoji" className="absolute left-0 top-full z-30 mt-1 w-[17.5rem] rounded-2xl border border-border p-2 shadow-xl" style={{ background: 'linear-gradient(var(--surface), var(--surface)), var(--bg)' }}>
          <div className="grid grid-cols-8 gap-0.5">
            {list.map((e) => (
              <button
                key={e}
                type="button"
                aria-label={e}
                aria-pressed={value === e}
                title={e === suggested ? `Suggested for “${name}”` : undefined}
                onClick={() => pick(e)}
                className={cn(
                  'grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-lg transition hover:bg-surface-2',
                  value === e && 'bg-primary-soft ring-1 ring-primary',
                  e === suggested && value !== e && 'ring-1 ring-dashed ring-primary/60',
                )}
              >
                {e}
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2 border-t border-border pt-2">
            <Input aria-label="Or type any emoji" placeholder="Or type your own" value={value} maxLength={4} onChange={(e) => onChange(e.target.value)} className="h-8 flex-1 text-center text-sm" />
            {value && (
              <button type="button" onClick={() => pick('')} className="cursor-pointer px-1 text-xs font-semibold text-muted hover:text-text">
                None
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
