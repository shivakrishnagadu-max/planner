import { useState } from 'react';
import { ChevronLeft, ChevronRight, HeartPulse } from 'lucide-react';
import { addDays, fmtDate, useToday } from '@/lib/dates';
import { Button, PageHeader } from '@/components/ui';
import { MedicineManager } from './Medicines';
import { RitualCards } from './Rituals';
import { MoodCard } from './MoodCard';
import { HabitGarden } from './HabitGarden';

export default function TrackPage() {
  const today = useToday();
  const [date, setDate] = useState(today);
  const isToday = date === today;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Track"
        icon={<HeartPulse className="h-6 w-6" />}
        subtitle="Water, breath, sleep, food and movement — plus your habits and hobbies."
        actions={
          <div className="flex items-center gap-1">
            <Button size="iconSm" variant="ghost" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-32 text-center text-sm font-semibold">{isToday ? 'Today' : fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
            <Button size="iconSm" variant="ghost" aria-label="Next day" disabled={isToday} onClick={() => setDate(addDays(date, 1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        }
      />
      <div className="space-y-8">
        {/* Mood first, then the day's rituals. */}
        <RitualCards date={date} lead={<MoodCard date={date} />} />
        <HabitGarden date={date} />
        <div className="card p-4">
          <MedicineManager compact />
          <p className="mt-2 text-xs text-muted">Today's doses are on the Today page, where you can tick them off.</p>
        </div>
      </div>
    </div>
  );
}
