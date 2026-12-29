/**
 * Track → Body & food. Overview (height, weight, BMI), the day's targets as a thali, and a food log
 * built on "my foods": enter a food once, then it's one tap. Every number shown is something you
 * logged or a target worked out from what you entered (and you can override any target).
 */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, Flag, Minus, Pencil, Plus, Ruler, Scale, Sparkles, Target, Trash2, Utensils, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  ACTIVITY_LEVELS,
  BMI_BAND_LABEL,
  BODY_GOALS,
  MEALS_OF_DAY,
  MEAL_LABEL,
  STARTER_FOODS,
  healthyWeightRange,
  portionWeight,
  smallWins,
  weightProgress,
  type BodyDay,
  type BodyProfile,
  type Food,
  type FoodLog,
  type MealOfDay,
} from '@lp/shared';
import { api } from '@/lib/api';
import { useInvalidate, useUpdatePreferences } from '@/hooks/useMe';
import { fmtDate, useToday } from '@/lib/dates';
import { Button, Card, CardHeader, Field, Input, Modal, ProgressBar, Select, Skeleton, Switch } from '@/components/ui';
import { cn } from '@/lib/cn';
import { Thali, WeightTrend } from './BodyVisuals';
import { DescribeIt, StarterBrowser } from './FoodFinder';

const bodyKey = (date: string) => ['body', date] as const;
const num = (v: string) => (v.trim() === '' ? null : Number(v));
const soft = (color: string, p: number) => `color-mix(in srgb, ${color} ${p}%, var(--surface))`;

/** Writes return the whole day, so the cache updates in place. */
export function useBodyWrite(date: string) {
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ method, path, body }: { method: 'post' | 'put' | 'del'; path: string; body?: unknown }) =>
      // A delete returns nothing here; the day is refetched instead.
      method === 'post' ? api.post<BodyDay>(path, body) : method === 'put' ? api.put<BodyDay>(path, body) : api.del(path).then(() => null),
    onSuccess: (day) => {
      if (day?.date === date) qc.setQueryData(bodyKey(date), day);
      invalidate(['body']);
    },
    onError: (e) => toast.error((e as Error).message),
  });
}

const mealNow = (): MealOfDay => {
  const h = new Date().getHours();
  return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 19 ? 'snack' : 'dinner';
};

// ---------------------------------------------------------------- profile
function ProfileForm({ day, onDone, first }: { day: BodyDay; onDone: () => void; first?: boolean }) {
  const p = day.profile;
  const write = useBodyWrite(day.date);
  const [height, setHeight] = useState(p?.heightCm ? String(p.heightCm) : '');
  const [weight, setWeight] = useState(day.weight.latest ? String(day.weight.latest.kg) : '');
  const [birthYear, setBirthYear] = useState(p?.birthYear ? String(p.birthYear) : '');
  const [sex, setSex] = useState<BodyProfile['sex']>(p?.sex ?? null);
  const [activity, setActivity] = useState<BodyProfile['activity']>(p?.activity ?? 'light');
  const [goal, setGoal] = useState<BodyProfile['goal']>(p?.goal ?? 'maintain');
  const [showBmi, setShowBmi] = useState(p?.showBmi ?? true);
  const [target, setTarget] = useState(p?.targetWeightKg ? String(p.targetWeightKg) : '');
  const [err, setErr] = useState<string | null>(null);
  const hNum = num(height);
  const range = hNum && hNum >= 50 && hNum <= 250 ? healthyWeightRange(hNum) : null;
  const nowKg = num(weight) ?? day.weight.latest?.kg ?? null;
  const year = new Date().getFullYear();

  const save = async () => {
    const h = num(height);
    const w = num(weight);
    const by = num(birthYear);
    if (!h || h < 50 || h > 250) return setErr('Enter your height in cm (50–250).');
    if (first && (!w || w < 2 || w > 500)) return setErr('Enter your weight in kg.');
    if (by !== null && (by < 1900 || by > year - 2)) return setErr('Check the birth year.');
    const tw = num(target);
    if (tw !== null && (tw < 20 || tw > 300)) return setErr('Enter the target weight in kg.');
    if (tw !== null && nowKg !== null && goal === 'lose' && tw >= nowKg) return setErr(`To lose a little, the target should be below your weight now (${nowKg} kg).`);
    if (tw !== null && nowKg !== null && goal === 'gain' && tw <= nowKg) return setErr(`To gain a little, the target should be above your weight now (${nowKg} kg).`);
    setErr(null);
    await write.mutateAsync({
      method: 'put',
      path: '/body/profile',
      body: {
        heightCm: h,
        birthYear: by,
        sex,
        activity,
        goal,
        showBmi,
        targetWeightKg: tw,
      },
    });
    if (first && w)
      await write.mutateAsync({
        method: 'put',
        path: '/body/weight',
        body: { date: day.date, weightKg: w },
      });
    toast.success(first ? 'All set — here are your daily targets' : 'Saved');
    onDone();
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Height (cm)">{(id) => <Input id={id} inputMode="decimal" placeholder="170" value={height} onChange={(e) => setHeight(e.target.value)} />}</Field>
        {first && <Field label="Weight (kg)">{(id) => <Input id={id} inputMode="decimal" placeholder="65" value={weight} onChange={(e) => setWeight(e.target.value)} />}</Field>}
        <Field label="Birth year" hint="For a closer estimate">{(id) => <Input id={id} inputMode="numeric" placeholder="1995" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} />}</Field>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-semibold text-muted">Body (used only in the calorie formula)</p>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Sex">
          {([['female', 'Female'], ['male', 'Male'], [null, 'Prefer not to say']] as const).map(([v, l]) => (
            <button key={l} type="button" role="radio" aria-checked={sex === v} onClick={() => setSex(v)} className={cn('cursor-pointer rounded-full border px-3 py-1.5 text-sm font-semibold', sex === v ? 'border-primary bg-primary-soft' : 'border-border hover:bg-surface-2')}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-semibold text-muted">How active are you?</p>
        <div className="grid gap-1.5 sm:grid-cols-2" role="radiogroup" aria-label="Activity">
          {ACTIVITY_LEVELS.map((a) => (
            <button key={a.value} type="button" role="radio" aria-checked={activity === a.value} onClick={() => setActivity(a.value)} className={cn('cursor-pointer rounded-xl border px-3 py-2 text-left', activity === a.value ? 'border-primary bg-primary-soft' : 'border-border hover:bg-surface-2')}>
              <span className="block text-sm font-semibold">{a.label}</span>
              <span className="block text-xs text-muted">{a.hint}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-semibold text-muted">Goal</p>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Goal">
          {BODY_GOALS.map((g) => (
            <button key={g.value} type="button" role="radio" aria-checked={goal === g.value} onClick={() => setGoal(g.value)} className={cn('cursor-pointer rounded-full border px-3 py-1.5 text-sm font-semibold', goal === g.value ? 'border-primary bg-primary-soft' : 'border-border hover:bg-surface-2')}>
              {g.label}
            </button>
          ))}
        </div>
        <div className="mt-3 grid items-end gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
          <Field label={goal === 'maintain' ? 'Weight to stay around (kg)' : 'Target weight (kg)'} hint="Optional">
            {(id) => (
              <Input
                id={id}
                inputMode="decimal"
                placeholder={nowKg ? String(goal === 'lose' ? Math.round(nowKg - 3) : goal === 'gain' ? Math.round(nowKg + 3) : nowKg) : '65'}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            )}
          </Field>
          {range && (
            <p className="pb-2 text-xs text-muted">
              A healthy range for {hNum} cm is{' '}
              <span className="font-semibold text-text">
                {range.low}–{range.high} kg
              </span>{' '}
              (BMI 18.5–24.9). {goal === 'lose' && 'Aim for about 0.5 kg a week; it lasts longer.'}
              {goal === 'gain' && 'Aim for about 0.25–0.5 kg a week.'}
              {range && nowKg !== null && goal !== 'maintain' && !target && (
                <button
                  type="button"
                  onClick={() => setTarget(String(goal === 'lose' ? Math.max(range.high, Math.round(nowKg - 5)) : Math.min(range.low, Math.round(nowKg + 3))))}
                  className="ml-1 cursor-pointer font-semibold text-primary hover:underline"
                >
                  Suggest one
                </button>
              )}
            </p>
          )}
        </div>
      </div>
      <label className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm">
        <span>
          Show BMI on the overview <span className="block text-xs text-muted">A rough measure — it can't tell muscle from fat.</span>
        </span>
        <Switch checked={showBmi} onChange={setShowBmi} label="Show BMI" />
      </label>
      {err && (
        <p role="alert" className="text-sm font-medium text-danger">
          {err}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {!first && (
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={write.isPending}>
          {first ? 'Work out my targets' : 'Save'}
        </Button>
      </div>
      <p className="text-xs text-muted">These are general estimates for healthy adults, not medical advice. You can set your own targets any time.</p>
    </form>
  );
}

// ---------------------------------------------------------------- overview
function Overview({ day, onEditProfile }: { day: BodyDay; onEditProfile: () => void }) {
  const write = useBodyWrite(day.date);
  const [kg, setKg] = useState('');
  const latest = day.weight.latest!;
  const month = day.weight.history.filter((w) => w.date >= new Date(Date.parse(day.date) - 30 * 86_400_000).toISOString().slice(0, 10));
  const change = month.length >= 2 ? Math.round((month.at(-1)!.kg - month[0]!.kg) * 10) / 10 : null;
  const loggedToday = latest.date === day.date;
  const activity = ACTIVITY_LEVELS.find((a) => a.value === day.profile!.activity);

  return (
    <Card>
      <CardHeader
        title="Overview"
        icon={<Scale className="h-5 w-5" />}
        action={
          <Button size="sm" variant="ghost" onClick={onEditProfile}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-surface-2 p-3">
          <p className="flex items-center gap-1 text-xs font-semibold text-muted">
            <Ruler className="h-3.5 w-3.5" /> Height
          </p>
          <p className="font-display text-2xl font-semibold tabular-nums">
            {day.profile!.heightCm}
            <span className="text-sm font-semibold text-muted"> cm</span>
          </p>
        </div>
        <div className="rounded-2xl bg-surface-2 p-3">
          <p className="flex items-center gap-1 text-xs font-semibold text-muted">
            <Scale className="h-3.5 w-3.5" /> Weight
          </p>
          <p className="font-display text-2xl font-semibold tabular-nums">
            {latest.kg}
            <span className="text-sm font-semibold text-muted"> kg</span>
          </p>
          <p className="text-[11px] text-muted">
            {loggedToday ? 'logged today' : `logged ${fmtDate(latest.date, { day: 'numeric', month: 'short' })}`}
            {change !== null && change !== 0 && ` · ${change > 0 ? '+' : '−'}${Math.abs(change)} kg in 30 days`}
          </p>
        </div>
      </div>
      <TargetProgress day={day} />
      <WeightTrend points={day.weight.history.slice(-30)} target={day.profile!.targetWeightKg} />
      {day.profile!.showBmi && day.bmi && (
        <p className="mt-1 text-xs text-muted tabular-nums">
          <span className="font-medium">BMI {day.bmi.value}</span> <span>· {BMI_BAND_LABEL[day.bmi.band]}</span>
          <span className="block text-[11px] text-muted">A rough measure: it can't tell muscle from fat.</span>
        </p>
      )}
      <form
        className="mt-3 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const w = num(kg);
          if (!w || w < 2 || w > 500) return toast.error('Enter your weight in kg');
          write.mutate({ method: 'put', path: '/body/weight', body: { date: day.date, weightKg: w } }, { onSuccess: () => setKg('') });
        }}
      >
        <Input inputMode="decimal" placeholder={loggedToday ? 'Update today’s weight (kg)' : 'Log today’s weight (kg)'} value={kg} onChange={(e) => setKg(e.target.value)} aria-label="Weight in kg" className="h-9" />
        <Button size="sm" type="submit" loading={write.isPending}>
          Save
        </Button>
      </form>
      {day.targets && (
        <p className="mt-3 text-[11px] text-muted tabular-nums">
          Resting about {day.targets.suggested.bmr.toLocaleString()} kcal · {activity?.label.toLowerCase()} ≈ {day.targets.suggested.tdee.toLocaleString()} kcal a day
        </p>
      )}
    </Card>
  );
}

/** Start → now → target, as words and a bar. */
function TargetProgress({ day }: { day: BodyDay }) {
  const p = day.profile!;
  const target = p.targetWeightKg;
  if (!target) return null;
  const now = day.weight.latest!.kg;
  if (p.goal === 'maintain') {
    const off = Math.round((now - target) * 10) / 10;
    return (
      <p className="mt-3 flex items-center gap-1.5 text-sm tabular-nums">
        <Flag className="h-3.5 w-3.5 text-primary" />
        Staying around <span className="font-semibold">{target} kg</span>
        <span className="text-muted">· {Math.abs(off) <= 1 ? 'right on track' : `${off > 0 ? '+' : '−'}${Math.abs(off)} kg`}</span>
      </p>
    );
  }
  const prog = weightProgress(p.goal, target, day.weight.history.length ? day.weight.history : [day.weight.latest!]);
  if (!prog) return null;
  return (
    <div className="mt-3 rounded-2xl bg-surface-2 p-3">
      <p className="flex flex-wrap items-center gap-x-1.5 text-sm tabular-nums">
        <Flag className="h-3.5 w-3.5 text-primary" />
        Target <span className="font-semibold">{target} kg</span>
        <span className="text-muted">· {prog.reached ? 'reached 🎉' : `${prog.leftKg} kg to go`}</span>
      </p>
      <ProgressBar className="mt-2" value={prog.done} color="var(--success)" />
      <p className="mt-1 flex justify-between text-[11px] text-muted">
        <span>
          {prog.start.kg} kg · {fmtDate(prog.start.date, { day: 'numeric', month: 'short' })}
        </span>
        <span>{Math.round(prog.done * 100)}% of the way</span>
      </p>
    </div>
  );
}

/** Small wins and gentle nudges, worked out from what you logged this week. */
function SmallWins({ day }: { day: BodyDay }) {
  const today = useToday();
  const wins = useMemo(
    () =>
      smallWins({
        today: day.date,
        goal: day.profile!.goal,
        targetWeightKg: day.profile!.targetWeightKg,
        heightCm: day.profile!.heightCm,
        weights: day.weight.history,
        days: day.recent,
        targets: day.targets
          ? {
              calories: day.targets.calories,
              proteinG: day.targets.proteinG,
              waterMl: day.targets.waterMl,
            }
          : null,
      }),
    [day],
  );
  return (
    <Card>
      <CardHeader
        title="Small wins"
        icon={<Sparkles className="h-5 w-5" />}
        subtitle={day.date === today ? 'From what you logged this week' : `The week up to ${fmtDate(day.date, { day: 'numeric', month: 'short' })}`}
      />
      <ul className="space-y-2">
        {wins.map((w, k) => (
          <motion.li
            key={w.id}
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: k * 0.06 }}
            className={cn('flex items-start gap-2.5 rounded-xl px-3 py-2 text-sm', w.tone === 'win' ? 'bg-success/10' : w.tone === 'nudge' ? 'bg-accent-2/10' : 'bg-surface-2')}
          >
            <span className="text-lg leading-tight" aria-hidden>
              {w.emoji}
            </span>
            <span>{w.text}</span>
          </motion.li>
        ))}
      </ul>
    </Card>
  );
}

// ---------------------------------------------------------------- targets
function TargetsForm({ day, onDone }: { day: BodyDay; onDone: () => void }) {
  const t = day.targets!;
  const write = useBodyWrite(day.date);
  const prefs = useUpdatePreferences();
  const [cal, setCal] = useState(t.custom.calories ? String(t.calories) : '');
  const [pro, setPro] = useState(t.custom.proteinG ? String(t.proteinG) : '');
  const [fib, setFib] = useState(t.custom.fiberG ? String(t.fiberG) : '');
  const [water, setWater] = useState(String(t.waterMl / 1000));
  const rows = [
    { label: 'Calories (kcal)', value: cal, set: setCal, suggested: t.suggested.calories },
    { label: 'Protein (g)', value: pro, set: setPro, suggested: t.suggested.proteinG },
    { label: 'Fibre (g)', value: fib, set: setFib, suggested: t.suggested.fiberG },
  ];
  const [waterAuto, setWaterAuto] = useState(false);
  const save = async () => {
    const litres = Number(water);
    if (!waterAuto && !(litres >= 0.5 && litres <= 6)) return toast.error('Water: 0.5 to 6 litres');
    await write.mutateAsync({
      method: 'put',
      path: '/body/profile',
      body: {
        caloriesTarget: num(cal),
        proteinTargetG: num(pro),
        fiberTargetG: num(fib),
      },
    });
    const ml = Math.round((litres * 1000) / 50) * 50;
    // An unchanged box keeps the goal following your weight; a new number becomes your own goal.
    if (waterAuto) await prefs.mutateAsync({ waterGoalAuto: true });
    else if (ml !== t.waterMl) await prefs.mutateAsync({ waterGoalMl: ml });
    toast.success('Targets saved');
    onDone();
  };
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="text-sm text-muted">Leave a box empty to use the suggested target.</p>
      {rows.map((r) => (
        <Field key={r.label} label={r.label} hint={`Suggested ${r.suggested.toLocaleString()}`}>
          {(id) => <Input id={id} inputMode="numeric" placeholder={String(r.suggested)} value={r.value} onChange={(e) => r.set(e.target.value)} />}
        </Field>
      ))}
      <Field label="Water (litres)" hint={`Suggested ${+(t.suggested.waterMl / 1000).toFixed(2)} L (about 35 ml per kg) · shared with the fish bowl in Track`}>
        {(id) => (
          <div className="flex items-center gap-2">
            <Input id={id} inputMode="decimal" value={water} disabled={waterAuto} onChange={(e) => setWater(e.target.value)} />
            <Button
              type="button"
              size="sm"
              variant={waterAuto ? 'soft' : 'ghost'}
              onClick={() => {
                setWaterAuto((a) => !a);
                setWater(String(t.suggested.waterMl / 1000));
              }}
              aria-pressed={waterAuto}
            >
              Follow my weight
            </Button>
          </div>
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={write.isPending || prefs.isPending}>
          Save targets
        </Button>
      </div>
    </form>
  );
}

function ThaliCard({ day, onTargets }: { day: BodyDay; onTargets: () => void }) {
  const t = day.targets!;
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  const today = useToday();
  const addGlass = useMutation({
    mutationFn: (delta: 1 | -1) => api.post('/rituals/water', { date: day.date, delta }),
    onSuccess: () => {
      invalidate(['body'], ['water']);
      void qc.invalidateQueries({ queryKey: ['rituals'] });
    },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Card>
      <CardHeader
        title={day.date === today ? "Today's plate" : `Plate · ${fmtDate(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}`}
        icon={<Target className="h-5 w-5" />}
        subtitle="Calories on the plate, protein, fibre and water in the bowls"
        action={
          <Button size="sm" variant="ghost" onClick={onTargets}>
            <Pencil className="h-3.5 w-3.5" /> Targets
          </Button>
        }
      />
      <Thali kcal={{ value: day.intake.kcal, target: t.calories }} protein={{ value: day.intake.proteinG, target: t.proteinG }} fiber={{ value: day.intake.fiberG, target: t.fiberG }} water={{ value: day.intake.waterMl, target: t.waterMl }} onWater={() => addGlass.mutate(1)} />
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2 text-xs text-muted">
        <span>Water:</span>
        <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => addGlass.mutate(-1)} disabled={day.intake.waterMl <= 0} aria-label="Take back a glass">
          <Minus className="h-3.5 w-3.5" />
        </Button>
        <span className="tabular-nums">
          {Math.round(day.intake.waterMl / day.glassMl)} of {Math.max(1, Math.ceil(t.waterMl / day.glassMl))} glasses ({day.glassMl} ml)
        </span>
        <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => addGlass.mutate(1)} aria-label="Add a glass">
          <Plus className="h-3.5 w-3.5" />
        </Button>
        {(t.custom.calories || t.custom.proteinG || t.custom.fiberG) && <span>· some targets are your own</span>}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- food log
const FOOD_EMOJI = ['🍚', '🫓', '🍲', '🥗', '🍳', '🥚', '🍗', '🐟', '🥛', '🍌', '🍎', '🥜', '☕', '🍪', '🍕', '🍜'];

function NewFoodForm({ date, meal, onDone }: { date: string; meal: MealOfDay; onDone: () => void }) {
  const write = useBodyWrite(date);
  const [name, setName] = useState('');
  const [portion, setPortion] = useState('');
  const [emoji, setEmoji] = useState<string | null>(null);
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [fiber, setFiber] = useState('');
  const [save, setSave] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    const k = num(kcal);
    if (!name.trim()) return setErr('Name the food');
    if (k === null || !Number.isFinite(k) || k < 0 || k > 5000) return setErr('Enter its calories (0–5000)');
    setErr(null);
    write.mutate(
      { method: 'post', path: '/food-logs', body: { date, meal, servings: 1, save, food: { name: name.trim(), portion: portion.trim() || null, emoji, kcal: Math.round(k), proteinG: num(protein) ?? 0, fiberG: num(fiber) ?? 0 } } },
      {
        onSuccess: () => {
          toast.success(save ? `${emoji ?? '🍽️'} ${name.trim()} logged and saved to your foods` : `${name.trim()} logged`);
          onDone();
        },
      },
    );
  };
  return (
    <motion.form
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      className="overflow-hidden"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="mt-3 space-y-3 rounded-2xl border border-border bg-surface-2 p-3">
        <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Input placeholder="Food, e.g. Roti" value={name} onChange={(e) => setName(e.target.value)} aria-label="Food name" autoFocus />
          <Input placeholder="Portion, e.g. 2 rotis" value={portion} onChange={(e) => setPortion(e.target.value)} aria-label="Portion" />
        </div>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Emoji">
          {FOOD_EMOJI.map((e) => (
            <button key={e} type="button" role="radio" aria-checked={emoji === e} onClick={() => setEmoji(emoji === e ? null : e)} className={cn('grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-lg', emoji === e ? 'bg-primary-soft ring-2 ring-primary' : 'hover:bg-surface')}>
              {e}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Calories (kcal)">{(id) => <Input id={id} inputMode="numeric" placeholder="240" value={kcal} onChange={(e) => setKcal(e.target.value)} />}</Field>
          <Field label="Protein (g)">{(id) => <Input id={id} inputMode="decimal" placeholder="7" value={protein} onChange={(e) => setProtein(e.target.value)} />}</Field>
          <Field label="Fibre (g)">{(id) => <Input id={id} inputMode="decimal" placeholder="4" value={fiber} onChange={(e) => setFiber(e.target.value)} />}</Field>
        </div>
        <p className="text-[11px] text-muted">Numbers are for the portion you wrote. Check the pack label, or a recipe or nutrition site.</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" /> Save to my foods for one-tap next time
        </label>
        {err && (
          <p role="alert" className="text-sm font-medium text-danger">
            {err}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={write.isPending}>
            Log to {MEAL_LABEL[meal].toLowerCase()}
          </Button>
        </div>
      </div>
    </motion.form>
  );
}

function LogRow({ log, date }: { log: FoodLog; date: string }) {
  const write = useBodyWrite(date);
  const step = (d: number) => {
    const s = Math.round((log.servings + d) * 2) / 2;
    if (s <= 0) write.mutate({ method: 'del', path: `/food-logs/${log.id}` });
    else write.mutate({ method: 'put', path: `/food-logs/${log.id}`, body: { servings: s } });
  };
  return (
    <motion.li layout initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="flex items-center gap-2 py-1.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-lg" aria-hidden>
        {log.emoji ?? '🍽️'}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{log.name}</p>
        <p className="text-[11px] text-muted tabular-nums">
          {log.kcal} kcal · {log.proteinG} g protein · {log.fiberG} g fibre
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-border">
        <button onClick={() => step(-0.5)} aria-label={`Less ${log.name}`} className="grid h-7 w-7 cursor-pointer place-items-center rounded-full hover:bg-surface-2">
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="min-w-8 text-center text-xs font-bold tabular-nums">×{log.servings}</span>
        <button onClick={() => step(0.5)} aria-label={`More ${log.name}`} className="grid h-7 w-7 cursor-pointer place-items-center rounded-full hover:bg-surface-2">
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
      <button onClick={() => write.mutate({ method: 'del', path: `/food-logs/${log.id}` })} aria-label={`Remove ${log.name}`} className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted hover:text-danger">
        <X className="h-4 w-4" />
      </button>
    </motion.li>
  );
}

function FoodLogCard({ day }: { day: BodyDay }) {
  const write = useBodyWrite(day.date);
  const [meal, setMeal] = useState<MealOfDay>(mealNow);
  const [adding, setAdding] = useState(false);
  const [browsing, setBrowsing] = useState(false); // Common foods hidden by default; tap the chip to open
  const [managing, setManaging] = useState(false);
  const byMeal = useMemo(() => MEALS_OF_DAY.map((m) => ({ meal: m, logs: day.logs.filter((l) => l.meal === m) })), [day.logs]);

  const quickAdd = (f: Food) =>
    write.mutate({ method: 'post', path: '/food-logs', body: { date: day.date, meal, foodId: f.id, servings: 1 } }, { onSuccess: () => toast.success(`${f.emoji ?? '🍽️'} ${f.name} → ${MEAL_LABEL[meal].toLowerCase()}`) });

  return (
    <Card>
      <CardHeader title="What you ate" icon={<Utensils className="h-5 w-5" />} subtitle="Describe it, pick a common food, or tap one of yours" />
      <div className="mb-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Meal">
        {MEALS_OF_DAY.map((m) => (
          <button key={m} role="radio" aria-checked={meal === m} onClick={() => setMeal(m)} className={cn('cursor-pointer rounded-full px-3 py-1.5 text-sm font-semibold transition', meal === m ? 'bg-primary text-on-primary' : 'bg-surface-2 text-muted hover:text-text')}>
            {MEAL_LABEL[m]}
          </button>
        ))}
      </div>

      <div className="mb-3">
        <DescribeIt date={day.date} meal={meal} />
      </div>

      <div className="flex flex-wrap gap-1.5" aria-label="My foods">
        {day.foods.map((f) =>
          managing ? (
            <span key={f.id} className="inline-flex items-center gap-1 rounded-full border border-dashed border-border py-1 pl-2.5 pr-1 text-sm">
              {f.emoji} {f.name}
              <button onClick={() => write.mutate({ method: 'del', path: `/foods/${f.id}` })} aria-label={`Delete ${f.name} from my foods`} className="grid h-6 w-6 cursor-pointer place-items-center rounded-full text-muted hover:text-danger">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </span>
          ) : (
            <motion.button
              key={f.id}
              whileTap={{ scale: 0.92 }}
              onClick={() => quickAdd(f)}
              disabled={write.isPending}
              title={`${f.portion ? `${f.portion}${portionWeight(f) ? ` (${portionWeight(f)})` : ''} · ` : ''}${f.kcal} kcal · ${f.proteinG} g protein · ${f.fiberG} g fibre${f.source ? ` · ${f.source}` : ''}`}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm font-semibold hover:border-primary disabled:opacity-60"
              style={{ background: soft('var(--primary)', 6) }}
            >
              <span aria-hidden>{f.emoji ?? '🍽️'}</span> {f.name}
              <span className="text-xs font-normal text-muted tabular-nums">{f.kcal}</span>
            </motion.button>
          ),
        )}
        {!managing && STARTER_FOODS.length > 0 && (
          <button onClick={() => setBrowsing((b) => !b)} aria-expanded={browsing} className={cn('inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-sm font-semibold', browsing ? 'border-primary bg-primary-soft' : 'border-border hover:border-primary')}>
            <BookOpen className="h-4 w-4" /> Common foods
          </button>
        )}
        {!managing && (
          <button onClick={() => setAdding((a) => !a)} aria-expanded={adding} className="inline-flex cursor-pointer items-center gap-1 rounded-full border-2 border-dashed border-border px-3 py-1.5 text-sm font-semibold text-primary hover:border-primary">
            <Plus className="h-4 w-4" /> New food
          </button>
        )}
        {day.foods.length > 0 && (
          <button onClick={() => setManaging((m) => !m)} className="cursor-pointer px-2 text-xs font-semibold text-muted hover:text-text">
            {managing ? 'Done' : 'Manage'}
          </button>
        )}
      </div>
      {browsing && !managing && <StarterBrowser date={day.date} meal={meal} />}
      <AnimatePresence>{adding && <NewFoodForm date={day.date} meal={meal} onDone={() => setAdding(false)} />}</AnimatePresence>

      <div className="mt-4 divide-y divide-border">
        {byMeal.map(({ meal: m, logs }) => (
          <section key={m} aria-label={MEAL_LABEL[m]} className="py-2">
            <div className="flex items-baseline justify-between">
              <h4 className="text-sm font-bold">{MEAL_LABEL[m]}</h4>
              {logs.length > 0 && <span className="text-xs text-muted tabular-nums">{logs.reduce((s, l) => s + l.kcal, 0)} kcal</span>}
            </div>
            {logs.length ? (
              <ul>
                <AnimatePresence initial={false}>
                  {logs.map((l) => (
                    <LogRow key={l.id} log={l} date={day.date} />
                  ))}
                </AnimatePresence>
              </ul>
            ) : (
              <p className="py-1 text-xs text-muted">Nothing yet</p>
            )}
          </section>
        ))}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- tab
export function BodyTab({ date }: { date: string }) {
  const q = useQuery({ queryKey: bodyKey(date), queryFn: () => api.get<BodyDay>(`/body?date=${date}`), placeholderData: (prev) => prev });
  const [dialog, setDialog] = useState<'profile' | 'targets' | null>(null);
  useEffect(() => setDialog(null), [date]);
  const day = q.data;
  if (q.isLoading || !day)
    return (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    );

  const ready = Boolean(day.profile?.heightCm && day.weight.latest && day.targets);
  if (!ready)
    return (
      <Card className="mx-auto max-w-2xl">
        <CardHeader title="Set up your body & food" icon={<Scale className="h-5 w-5" />} subtitle="A few numbers, and we'll suggest daily calories, protein, fibre and water" />
        <ProfileForm day={day} first onDone={() => undefined} />
      </Card>
    );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:items-start">
        <div className="min-w-0 space-y-5">
          <Overview day={day} onEditProfile={() => setDialog('profile')} />
          <SmallWins day={day} />
        </div>
        <ThaliCard day={day} onTargets={() => setDialog('targets')} />
      </div>
      <FoodLogCard day={day} />
      <Modal open={dialog === 'profile'} onClose={() => setDialog(null)} title="Your body" size="lg">
        <ProfileForm day={day} onDone={() => setDialog(null)} />
      </Modal>
      <Modal open={dialog === 'targets'} onClose={() => setDialog(null)} title="Daily targets">
        <TargetsForm day={day} onDone={() => setDialog(null)} />
      </Modal>
    </div>
  );
}
