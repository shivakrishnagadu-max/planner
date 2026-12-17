import { useSearchParams } from 'react-router';
import { HeartPulse } from 'lucide-react';
import { PageHeader, Tabs } from '@/components/ui';
import { WaterTab } from './WaterTab';
import { SleepTab } from './SleepTab';
import { MedicinesTab } from './MedicinesTab';
import { MoodTab } from './MoodTab';

type Tab = 'water' | 'sleep' | 'medicines' | 'mood';
const TABS: { value: Tab; label: string }[] = [
  { value: 'water', label: '💧 Water' },
  { value: 'sleep', label: '🌙 Sleep' },
  { value: 'medicines', label: '💊 Medicines' },
  { value: 'mood', label: '🙂 Mood' },
];

export default function HealthPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.value === params.get('tab')) ? params.get('tab') : 'water') as Tab;
  return (
    <div>
      <PageHeader title="Health Tracker" subtitle="Small daily habits, big feel-good results." icon={<HeartPulse className="h-6 w-6" />} />
      <div className="mb-5 overflow-x-auto">
        <Tabs value={tab} onChange={(v) => setParams({ tab: v }, { replace: true })} options={TABS} />
      </div>
      {tab === 'water' && <WaterTab />}
      {tab === 'sleep' && <SleepTab />}
      {tab === 'medicines' && <MedicinesTab />}
      {tab === 'mood' && <MoodTab />}
    </div>
  );
}
