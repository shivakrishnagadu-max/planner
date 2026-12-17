import { motion } from 'framer-motion';
import { Check, Palette } from 'lucide-react';
import { toast } from 'sonner';
import type { ThemeId } from '@lp/shared';
import { THEMES } from '@/themes/themes';
import { ThemeArt } from '@/themes/ThemeArt';
import { useMe, useUpdatePreferences } from '@/hooks/useMe';
import { PageHeader } from '@/components/ui';
import { cn } from '@/lib/cn';

/** Each preview renders inside its own data-theme scope, so all six show their real tokens at once. */
function Preview({ id }: { id: ThemeId }) {
  return (
    <div data-theme={id} className="pointer-events-none overflow-hidden rounded-2xl border border-border" style={{ background: 'var(--bg)', backgroundImage: 'var(--page-bg)', color: 'var(--text)' }}>
      <div className="hero-gradient relative h-24">
        <ThemeArt theme={id} className="absolute inset-0" />
      </div>
      <div className="grid grid-cols-3 gap-2 p-3">
        <div className="card col-span-2 p-3" style={{ borderRadius: 'calc(var(--radius) * .7)' }}>
          <div className="h-2 w-16 rounded-full" style={{ background: 'var(--text-muted)', opacity: 0.5 }} />
          <div className="mt-2 h-3 w-24 rounded-full" style={{ background: 'var(--text)' }} />
          <div className="mt-3 h-2 w-full rounded-full" style={{ background: 'var(--surface-2)' }}>
            <div className="h-2 w-2/3 rounded-full" style={{ background: 'var(--primary)' }} />
          </div>
        </div>
        <div className="card grid place-items-center p-2" style={{ borderRadius: 'calc(var(--radius) * .7)' }}>
          <div className="h-10 w-10 rounded-full border-[5px]" style={{ borderColor: 'var(--c1)', borderRightColor: 'var(--border)' }} />
        </div>
        <div className="col-span-3 flex gap-2">
          <span className="rounded-lg px-3 py-1.5 text-[11px] font-semibold" style={{ background: 'var(--primary)', color: 'var(--on-primary)' }}>Primary</span>
          <span className="rounded-lg px-3 py-1.5 text-[11px] font-semibold" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>Soft</span>
          <span className="ml-auto flex gap-1">{[1, 2, 3, 4].map((n) => <span key={n} className="h-5 w-5 rounded-full" style={{ background: `var(--c${n})` }} />)}</span>
        </div>
      </div>
    </div>
  );
}

export default function ThemeGalleryPage() {
  const me = useMe();
  const update = useUpdatePreferences();
  const current = me.data?.preferences.theme;
  return (
    <div>
      <PageHeader title="Theme Gallery" icon={<Palette className="h-6 w-6" />} subtitle="Pick a look that feels like you. It switches instantly and is saved to your account." />
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {THEMES.map((t, i) => (
          <motion.button
            key={t.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            whileHover={{ y: -4 }}
            onClick={() => update.mutate({ theme: t.id }, { onSuccess: () => toast.success(`${t.name} theme applied`) })}
            aria-pressed={current === t.id}
            className={cn('card cursor-pointer p-3 text-left transition', current === t.id && 'ring-4 ring-primary')}
          >
            <Preview id={t.id} />
            <div className="mt-3 flex items-center justify-between px-1">
              <div>
                <p className="font-display text-lg font-bold">{t.name}</p>
                <p className="text-sm text-muted">{t.tagline}</p>
              </div>
              {current === t.id ? (
                <span className="flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-bold text-on-primary"><Check className="h-3.5 w-3.5" /> Active</span>
              ) : (
                <span className="flex gap-1">{t.swatches.slice(0, 4).map((s) => <span key={s} className="h-4 w-4 rounded-full border border-border" style={{ background: s }} />)}</span>
              )}
            </div>
          </motion.button>
        ))}
      </div>
    </div>
  );
}
