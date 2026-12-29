import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BellRing, Download, Palette, Settings, ShieldAlert, Target, User } from 'lucide-react';
import { ThemePicker } from '@/features/themes/ThemeGalleryPage';
import { toast } from 'sonner';
import { CURRENCIES, guessCurrency, type UserProfile } from '@lp/shared';
import { api } from '@/lib/api';
import { useMe, useUpdatePreferences } from '@/hooks/useMe';
import { useAuth } from '@/lib/auth';
import { Button, Card, CardHeader, Field, Input, Modal, PageHeader, Select, Switch } from '@/components/ui';
import { AiUsageCard } from './AiUsageCard';
import { WhatsAppCard } from './WhatsAppCard';
import { PrivacyChoicesCard } from './PrivacyChoicesCard';

const ZONES: string[] = (() => {
  let zones: string[];
  try {
    zones = (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone');
  } catch {
    zones = ['UTC', 'Asia/Kolkata', 'Europe/London', 'America/New_York'];
  }
  // Asia first (India at the top), then the rest alphabetically.
  const rank = (z: string) => (z === 'Asia/Kolkata' ? 0 : z.startsWith('Asia/') ? 1 : 2);
  return [...new Set(['Asia/Kolkata', ...zones])].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
})();

export function currencyLabel(code: string): string {
  try {
    const symbol = new Intl.NumberFormat(undefined, { style: 'currency', currency: code })
      .formatToParts(0)
      .find((part) => part.type === 'currency')?.value;
    return symbol && symbol !== code ? `${symbol} ${code}` : code;
  } catch {
    return code;
  }
}

function zoneLabel(zone: string): string {
  const name = zone.replace(/_/g, ' ');
  try {
    const offset = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'shortOffset' })
      .formatToParts(new Date())
      .find((part) => part.type === 'timeZoneName')?.value;
    return offset ? `${name} (${offset})` : name;
  } catch {
    return name;
  }
}

export default function SettingsPage() {
  const me = useMe();
  const qc = useQueryClient();
  const prefsMut = useUpdatePreferences();
  const { signOut } = useAuth();
  const [name, setName] = useState('');
  const [tz, setTz] = useState('');
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>('Notification' in window ? Notification.permission : 'unsupported');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [themesOpen, setThemesOpen] = useState(false);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (me.data) {
      setName(me.data.profile.displayName);
      setTz(me.data.profile.timezone);
    }
  }, [me.data]);

  const profile = useMutation({
    mutationFn: () => api.put<UserProfile>('/me/profile', { displayName: name, timezone: tz }),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success('Profile saved');
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const exportData = async () => {
    try {
      const blob = await api.blob('/me/export', { confirm: 'EXPORT' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `my-life-planner-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const deleteAccount = async () => {
    try {
      await api.del('/me?confirm=DELETE');
      toast.success('Your account and all data were deleted');
      await signOut();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const p = me.data?.preferences;
  const save = (patch: Parameters<typeof prefsMut.mutate>[0]) => prefsMut.mutate(patch, { onSuccess: () => toast.success('Saved'), onError: (e) => toast.error((e as Error).message) });

  if (!me.data || !p) return null;
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Settings" icon={<Settings className="h-6 w-6" />} subtitle="Make the planner yours." />
      <div className="space-y-4">
        <Card>
          <CardHeader title="Profile" icon={<User className="h-4 w-4" />} subtitle={me.data.profile.email ?? undefined} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Display name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
            <Field label="Time zone" hint={tz !== browserTz ? `This device is in ${browserTz}` : 'Dates and reminders use this zone.'}>
              {(id) => (
                <Select id={id} value={tz} onChange={(e) => setTz(e.target.value)}>
                  {[...new Set([tz, ...ZONES])].filter(Boolean).map((z) => <option key={z} value={z}>{zoneLabel(z)}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Currency" hint="Used by the Money tracker. Changing it relabels amounts — it doesn't convert them.">
              {(id) => (
                <Select id={id} value={p.currency ?? ''} onChange={(e) => e.target.value && save({ currency: e.target.value })}>
                  {!p.currency && <option value="">Choose…</option>}
                  {[...new Set([...(p.currency ? [p.currency] : []), guessCurrency(me.data.profile.timezone), ...CURRENCIES])].map((c) => (
                    <option key={c} value={c}>
                      {currencyLabel(c)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <div className="mt-4 flex gap-2">
            <Button onClick={() => profile.mutate()} loading={profile.isPending}>Save profile</Button>
            {tz !== browserTz && <Button variant="outline" onClick={() => setTz(browserTz)}>Use this device's zone</Button>}
          </div>
        </Card>

        <AiUsageCard />
        <Card>
          <PrivacyChoicesCard embedded />
          <div className="my-6 border-t border-border" />
          <WhatsAppCard embedded />
          <div className="my-6 border-t border-border" />
          <CardHeader title="Your data" icon={<ShieldAlert className="h-4 w-4" />} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportData}><Download className="h-4 w-4" /> Export all my data</Button>
            <Button variant="danger" onClick={() => setConfirmDelete(true)}>Delete account</Button>
          </div>
        </Card>

        <Card>
          <CardHeader title="Your day" icon={<Target className="h-4 w-4" />} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="My day starts" hint="Used by Plan My Day">{(id) => <Input id={id} type="time" defaultValue={p.dayStart} onBlur={(e) => e.target.value !== p.dayStart && save({ dayStart: e.target.value })} />}</Field>
            <Field label="My day ends">{(id) => <Input id={id} type="time" defaultValue={p.dayEnd} onBlur={(e) => e.target.value !== p.dayEnd && save({ dayEnd: e.target.value })} />}</Field>
            <div className="flex items-center justify-between gap-4 rounded-xl bg-surface-2 px-3 py-2">
              <div>
                <p className="text-sm font-semibold">Track water</p>
                <p className="text-xs text-muted">Adds a “+ glass” button to your check-in</p>
              </div>
              <Switch checked={p.trackWater} onChange={(v) => save({ trackWater: v })} label="Track water" />
            </div>
            {p.trackWater && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Daily water goal (ml)" hint={p.waterGoalAuto ? 'Follows your weight (about 35 ml per kg)' : 'Your own goal'}>
                    {(id) => (
                      <Input
                        key={p.waterGoalMl}
                        id={id}
                        type="number"
                        min={250}
                        max={10000}
                        step={50}
                        defaultValue={p.waterGoalMl}
                        onBlur={(e) => Number(e.target.value) !== p.waterGoalMl && save({ waterGoalMl: Number(e.target.value) })}
                      />
                    )}
                  </Field>
                  <Field label="One glass (ml)" hint={`${Math.max(1, Math.ceil(p.waterGoalMl / p.glassMl))} glasses a day`}>
                    {(id) => (
                      <Input
                        key={p.glassMl}
                        id={id}
                        type="number"
                        min={100}
                        max={1000}
                        step={50}
                        defaultValue={p.glassMl}
                        onBlur={(e) => Number(e.target.value) !== p.glassMl && save({ glassMl: Number(e.target.value) })}
                      />
                    )}
                  </Field>
                </div>
                {!p.waterGoalAuto && (
                  <button onClick={() => save({ waterGoalAuto: true })} className="cursor-pointer text-xs font-semibold text-primary hover:underline">
                    Follow my weight instead
                  </button>
                )}
              </>
            )}
          </div>
        </Card>

        <Card id="themes">
          <div className="flex items-start justify-between gap-3">
            <CardHeader title="Theme" icon={<Palette className="h-4 w-4" />} subtitle="Switches instantly and is saved to your account" />
            <button onClick={() => setThemesOpen((o) => !o)} aria-expanded={themesOpen} className="cursor-pointer rounded-full border border-border px-3 py-1.5 text-sm font-semibold hover:border-primary">
              {themesOpen ? 'Hide themes' : 'Show themes'}
            </button>
          </div>
          {themesOpen && <ThemePicker />}
        </Card>

        <Card>
          <CardHeader title="Notifications" icon={<BellRing className="h-4 w-4" />} />
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">In-app notifications</p>
                <p className="text-xs text-muted">Pop-ups inside the app when a reminder fires.</p>
              </div>
              <Switch label="In-app notifications" checked={p.inAppNotifications} onChange={(v) => save({ inAppNotifications: v })} />
            </div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Browser notifications</p>
                <p className="text-xs text-muted">
                  {perm === 'unsupported' ? 'Not supported in this browser.' : perm === 'denied' ? 'Blocked — allow notifications for this site in your browser settings.' : perm === 'default' ? 'Your browser needs your permission first.' : 'Allowed on this device.'}
                </p>
              </div>
              {perm === 'default' ? (
                <Button size="sm" onClick={async () => setPerm(await Notification.requestPermission())}>Allow</Button>
              ) : (
                <Switch label="Browser notifications" checked={p.browserNotifications} onChange={(v) => save({ browserNotifications: v })} />
              )}
            </div>
            <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
              Reminders are scheduled on our servers, so they fire on time even when the app is closed — you'll find them in the 🔔 inbox. A system pop-up on your device appears while the app is open in a browser tab;
              browsers and operating systems may delay or silence notifications (Focus / Do Not Disturb, battery saver), so please don't rely on them for critical medical timing.
            </p>
          </div>
        </Card>

      </div>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete your account?"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>Keep my account</Button>
            <Button variant="danger" disabled={typed !== 'DELETE'} onClick={deleteAccount}>Delete forever</Button>
          </>
        }
      >
        <p className="text-sm">This permanently deletes every event, task, reminder, health log, photo and diary entry. It cannot be undone. Consider exporting your data first.</p>
        <Field label='Type "DELETE" to confirm' className="mt-4">{(id) => <Input id={id} value={typed} onChange={(e) => setTyped(e.target.value)} />}</Field>
      </Modal>
    </div>
  );
}
