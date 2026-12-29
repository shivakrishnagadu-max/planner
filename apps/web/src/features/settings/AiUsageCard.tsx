import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { BILLING_PLANS, type AiUsageSummary } from '@lp/shared';
import { api } from '@/lib/api';
import { Card, CardHeader } from '@/components/ui';

const FEATURE_LABEL: Record<string, string> = {
  assistant: 'Assistant',
  plan_my_day: 'Plan My Day',
  food_estimate: 'Food estimate',
  diary_summary: 'Diary summary',
  tiny_step: '2-minute step idea',
  receipt_scan: 'Receipt scan',
};

export function AiUsageCard() {
  const usage = useQuery({
    queryKey: ['billing', 'ai-usage'],
    queryFn: () => api.get<AiUsageSummary>('/billing/ai-usage'),
  });
  const u = usage.data;
  const reset = u
    ? new Date(u.resetAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;
  const pct = u && u.limits.monthlyRequests > 0 ? Math.min(100, (u.requests / u.limits.monthlyRequests) * 100) : 0;

  return (
    <Card>
      <CardHeader title="AI usage" icon={<Sparkles className="h-4 w-4" />} subtitle="Assistant, Plan My Day, food estimates, diary summaries and receipt scans" />
      {usage.isLoading ? (
        <p className="text-sm text-muted">Loading AI usage…</p>
      ) : usage.isError || !u ? (
        <p className="text-sm text-muted">Could not load AI usage right now.</p>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl bg-surface-2 px-3 py-2">
            <p className="text-sm font-semibold">
              {u.requests} of {u.limits.monthlyRequests} AI requests used this month
            </p>
            <p className="text-xs text-muted">
              {BILLING_PLANS[u.plan].name} plan · {u.remainingRequests} remaining · resets {reset}
            </p>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-border"
              role="progressbar"
              aria-valuenow={Math.round(pct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="AI requests used"
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <p className="text-xs text-muted">
            {u.scans.used} of {u.scans.limit} receipt scans used this month. Each scan is also 1 AI request.
          </p>
          {(u.events ?? []).length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted">This month&apos;s AI requests</p>
              <ul className="mt-1 max-h-56 divide-y divide-border overflow-y-auto">
                {(u.events ?? []).map((e) => (
                  <li key={e.id} className="flex items-center justify-between py-1.5 text-xs">
                    <span>{FEATURE_LABEL[e.feature]}</span>
                    <span className="text-muted">
                      {new Date(e.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                      {e.status !== 'success' ? ` · ${e.status}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {u.limitReached ? (
            <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
              You have reached this month&apos;s AI limit. The planner still works with built-in rules, and AI resets on{' '}
              {reset}. Upgrade to AI Premium for a much higher limit.
            </p>
          ) : u.plan !== 'ai_premium' ? (
            <p className="text-xs text-muted">AI Premium includes 1,000 AI requests a month.</p>
          ) : null}
        </div>
      )}
    </Card>
  );
}
