import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  CONSENT_PURPOSE_INFO,
  isAlwaysOnConsentPurpose,
  type ConsentPurpose,
  type ConsentRecord,
} from '@lp/shared';
import { api } from '@/lib/api';
import { qk } from '@/hooks/useMe';
import { Card, CardHeader, ErrorNote, Switch } from '@/components/ui';

export function PrivacyChoicesCard({ embedded = false }: { embedded?: boolean } = {}) {
  const qc = useQueryClient();
  const [showDetails, setShowDetails] = useState(false);
  const consents = useQuery({
    queryKey: ['me', 'consents'],
    queryFn: () => api.get<ConsentRecord[]>('/me/consents'),
  });

  const save = useMutation({
    mutationFn: (input: { purpose: ConsentPurpose; granted: boolean }) =>
      api.put<ConsentRecord[]>('/me/consents', {
        consents: { [input.purpose]: input.granted },
        source: 'settings',
      }),
    onSuccess: (data, input) => {
      qc.setQueryData(['me', 'consents'], data);
      qc.invalidateQueries({ queryKey: qk.me });
      qc.invalidateQueries({ queryKey: ['whatsapp'] });
      toast.success(input.granted ? 'Consent saved' : 'Consent withdrawn');
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const byPurpose = new Map((consents.data ?? []).map((c) => [c.purpose, c]));

  const content = (
    <>
      <CardHeader
        title="Privacy choices"
        icon={<ShieldCheck className="h-4 w-4" />}
        subtitle="These choices are turned on when you accept the Terms at sign-up. Withdraw anytime; turning a choice off stops that optional processing."
      />
      <ErrorNote error={consents.error} />
      <button
        type="button"
        aria-expanded={showDetails}
        onClick={() => setShowDetails((v) => !v)}
        className="mb-3 cursor-pointer text-xs font-semibold text-primary hover:underline"
      >
        {showDetails ? 'Hide details' : 'Show details'}
      </button>
      <div className="space-y-4">
        {CONSENT_PURPOSE_INFO.filter((info) => !isAlwaysOnConsentPurpose(info.purpose)).map((info) => {
          const record = byPurpose.get(info.purpose);
          const granted = record?.granted ?? false;
          return (
            <div key={info.purpose} className="flex items-start justify-between gap-4 rounded-xl bg-surface-2 px-3 py-3">
              <div>
                <p className="text-sm font-semibold">{info.label}</p>
                {showDetails && <p className="mt-1 text-xs leading-5 text-muted">{info.description}</p>}
                {record?.updatedAt && (
                  <p className="mt-1 text-[11px] text-muted">
                    {granted ? 'Granted' : 'Withdrawn'} · version {record.version} · {new Date(record.updatedAt).toLocaleString()}
                  </p>
                )}
              </div>
              <Switch
                label={info.label}
                checked={granted}
                onChange={(v) => save.mutate({ purpose: info.purpose, granted: v })}
              />
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-xs leading-5 text-muted">
        Accepting the Terms at sign-up turns all of these choices on; turning one off here
        withdraws that consent. Product analytics and marketing messages are always on
        under the Terms of Service and cannot be turned off here. Essential account,
        payment, security and service processing
        continues as described in the Privacy Policy.
      </p>
    </>
  );
  return embedded ? content : <Card>{content}</Card>;
}
