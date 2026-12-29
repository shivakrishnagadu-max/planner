import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BILLING_PLANS, ScanLimits, type AdminScanLimits, type BillingPlanId } from '@lp/shared';
import { api } from '@/lib/api';
import { qk } from '@/hooks/useMe';
import { fmtDateTime, useTimeZone } from '@/lib/dates';
import { Button, Card, CardHeader, ErrorNote, Field, Input, Skeleton } from '@/components/ui';

const PLANS: BillingPlanId[] = ['free', 'founding', 'base', 'ai_premium'];
type Draft = Record<BillingPlanId, string>;
const toDraft = (l: ScanLimits) => Object.fromEntries(PLANS.map((p) => [p, String(l[p])])) as Draft;
const parse = (d: Draft) => ScanLimits.safeParse(Object.fromEntries(PLANS.map((p) => [p, d[p].trim() === '' ? NaN : Number(d[p])])));

export default function LimitsPage() {
  const tz = useTimeZone();
  const qc = useQueryClient();
  const key = qk.admin('scan-limits');
  const q = useQuery({ queryKey: key, queryFn: () => api.get<AdminScanLimits>('/manage/scan-limits') });
  const [edited, setEdited] = useState<Draft | null>(null);
  const save = useMutation({
    mutationFn: (limits: ScanLimits) => api.put<AdminScanLimits>('/manage/scan-limits', limits),
    onSuccess: (data) => {
      qc.setQueryData(key, data);
      qc.invalidateQueries({ queryKey: ['billing', 'ai-usage'] });
      setEdited(null);
      toast.success('Scan limits saved');
    },
  });
  if (q.isError) return <ErrorNote error={q.error} />;
  if (!q.data) return <Skeleton className="h-64" />;
  const saved = toDraft(q.data.limits);
  const draft = edited ?? saved;
  const parsed = parse(draft);
  const problem = (p: BillingPlanId) => (parsed.success || !parsed.error.issues.some((i) => i.path[0] === p) ? undefined : 'Use a whole number from 0 to 1,000');
  const changed = PLANS.some((p) => draft[p] !== saved[p]);
  return (
    <Card className="max-w-xl">
      <CardHeader title="Receipt scans a month" />
      <p className="mb-4 text-sm text-muted">How many receipts each person can scan. Changes apply straight away. Use 0 to turn scanning off for a plan.</p>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (parsed.success && changed) save.mutate(parsed.data);
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {PLANS.map((p) => (
            <Field key={p} label={BILLING_PLANS[p].name} error={problem(p)}>
              {(id) => <Input id={id} inputMode="numeric" autoComplete="off" value={draft[p]} onChange={(e) => setEdited({ ...draft, [p]: e.target.value })} />}
            </Field>
          ))}
        </div>
        <p className="text-sm text-muted">Each scan also counts towards the plan’s monthly AI requests and AI cost, so people can reach those first.</p>
        <ErrorNote error={save.error} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={save.isPending} disabled={!changed || !parsed.success}>Save limits</Button>
          <Button type="button" variant="outline" onClick={() => setEdited(toDraft(q.data.defaults))}>Use suggested numbers</Button>
        </div>
        <p className="text-xs text-muted">
          {q.data.updatedAt ? `Last changed ${fmtDateTime(q.data.updatedAt, tz)}${q.data.updatedBy ? ` by ${q.data.updatedBy}` : ''}` : 'These are the suggested numbers. Nobody has changed them yet.'}
        </p>
      </form>
    </Card>
  );
}
