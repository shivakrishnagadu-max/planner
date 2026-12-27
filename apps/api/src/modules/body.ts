/**
 * Body & food: height and target inputs, a weight log, "my foods" (entered once, then one tap) and
 * the food log. Daily targets are worked out from the latest weight (shared/body.ts) and can be
 * overridden. Water reuses the Track water log and its goal, so there's one water number.
 */
import { z } from 'zod';
import {
  BodyProfileInput,
  BodyProfilePatch,
  FoodEstimateInput,
  FoodInput,
  FoodLogBatchInput,
  FoodLogInput,
  FoodLogPatch,
  FoodPatch,
  IsoDate,
  STARTER_FOODS,
  WeightInput,
  addDays,
  bmiOf,
  dayRangeUtc,
  localDate,
  matchFood,
  normaliseFood,
  parseItem,
  servingsFor,
  splitFoods,
  suggestTargets,
  type BodyDay,
  type BodyProfile,
  type Food,
  type FoodEstimate,
  type FoodEstimateItem,
  type FoodLog,
} from '@lp/shared';
import { aiConfigured, chatJson } from '../core/ai';
import { route, uuidParam } from '../core/http';
import { buildUpdate, camel, camelAll, type Db } from '../core/db';
import { badRequest, notFound } from '../core/errors';
import { getPreferences } from './me';

const PROFILE_COLS = {
  heightCm: 'height_cm',
  sex: 'sex',
  birthYear: 'birth_year',
  activity: 'activity',
  goal: 'goal',
  caloriesTarget: 'calories_target',
  proteinTargetG: 'protein_target_g',
  fiberTargetG: 'fiber_target_g',
  showBmi: 'show_bmi',
  targetWeightKg: 'target_weight_kg',
};
const FOOD_COLS = {
  name: 'name',
  portion: 'portion',
  emoji: 'emoji',
  kcal: 'kcal',
  proteinG: 'protein_g',
  fiberG: 'fiber_g',
  archived: 'archived',
  source: 'source',
};
const r1 = (n: number) => Math.round(n * 10) / 10;

function notFuture(date: string, tz: string) {
  if (date > localDate(new Date(), tz)) throw badRequest("That day hasn't happened yet");
}

export async function bodyDay(db: Db, userId: string, date: string, tz: string): Promise<BodyDay> {
  const row = await db.one('SELECT height_cm, sex, birth_year, activity, goal, calories_target, protein_target_g, fiber_target_g, show_bmi, target_weight_kg FROM body_profiles WHERE user_id = $1', [
    userId,
  ]);
  const profile = row ? camel<BodyProfile>(row) : null;

  // The weight that applies on `date` is the latest one logged on or before it.
  const history = (await db.query<{ date: string; kg: number }>(
    "SELECT to_char(log_date, 'YYYY-MM-DD') AS date, weight_kg AS kg FROM weight_logs WHERE log_date BETWEEN $1 AND $2 ORDER BY log_date",
    [addDays(date, -180), date],
  ));
  const latestRow = history.at(-1) ?? (await db.one<{ date: string; kg: number }>("SELECT to_char(log_date, 'YYYY-MM-DD') AS date, weight_kg AS kg FROM weight_logs WHERE log_date <= $1 ORDER BY log_date DESC LIMIT 1", [date]));
  const latest = latestRow ?? null;

  const prefs = await getPreferences(db, userId);
  let targets: BodyDay['targets'] = null;
  let bmi: BodyDay['bmi'] = null;
  if (profile?.heightCm && latest) {
    const age = profile.birthYear ? Number(date.slice(0, 4)) - profile.birthYear : null;
    const s = suggestTargets({ heightCm: profile.heightCm, weightKg: latest.kg, age, sex: profile.sex, activity: profile.activity, goal: profile.goal });
    targets = {
      calories: profile.caloriesTarget ?? s.calories,
      proteinG: profile.proteinTargetG ?? s.proteinG,
      fiberG: profile.fiberTargetG ?? s.fiberG,
      waterMl: prefs.waterGoalMl,
      suggested: s,
      custom: { calories: profile.caloriesTarget !== null, proteinG: profile.proteinTargetG !== null, fiberG: profile.fiberTargetG !== null },
    };
    bmi = bmiOf(profile.heightCm, latest.kg);
  }

  const logs = camelAll<FoodLog>(await db.query("SELECT id, to_char(log_date, 'YYYY-MM-DD') AS log_date, meal, food_id, name, emoji, servings, kcal, protein_g, fiber_g, logged_at FROM food_logs WHERE log_date = $1 ORDER BY logged_at", [date]));
  const foods = camelAll<Food>(
    await db.query(
      `SELECT f.id, f.name, f.portion, f.emoji, f.kcal, f.protein_g, f.fiber_g, f.archived, f.source, count(l.id)::int AS uses
       FROM foods f LEFT JOIN food_logs l ON l.food_id = f.id
       WHERE NOT f.archived GROUP BY f.id ORDER BY count(l.id) DESC, max(l.logged_at) DESC NULLS LAST, f.name`,
    ),
  );
  const { start, end } = dayRangeUtc(date, tz);
  const waterMl = (await db.one<{ ml: number }>('SELECT coalesce(sum(amount_ml), 0)::int AS ml FROM water_logs WHERE logged_at >= $1 AND logged_at < $2', [start, end]))!.ml;

  // The 7 days ending on `date`, for small wins: food per day, and water per local day.
  const from = addDays(date, -6);
  const food = await db.query<{
    date: string;
    kcal: number;
    protein: number;
    n: number;
  }>("SELECT to_char(log_date, 'YYYY-MM-DD') AS date, sum(kcal)::int AS kcal, sum(protein_g)::float AS protein, count(*)::int AS n FROM food_logs WHERE log_date BETWEEN $1 AND $2 GROUP BY log_date", [
    from,
    date,
  ]);
  const water = await db.query<{ date: string; ml: number }>(
    "SELECT to_char((logged_at AT TIME ZONE $3)::date, 'YYYY-MM-DD') AS date, sum(amount_ml)::int AS ml FROM water_logs WHERE logged_at >= $1 AND logged_at < $2 GROUP BY 1",
    [dayRangeUtc(from, tz).start, end, tz],
  );
  const recent = Array.from({ length: 7 }, (_, k) => {
    const d = addDays(from, k);
    const f = food.find((x) => x.date === d);
    return {
      date: d,
      kcal: f?.kcal ?? 0,
      proteinG: r1(f?.protein ?? 0),
      waterMl: water.find((x) => x.date === d)?.ml ?? 0,
      foodLogged: Boolean(f?.n),
    };
  });

  return {
    date,
    profile,
    weight: { latest, history },
    targets,
    bmi,
    intake: {
      kcal: logs.reduce((s, l) => s + l.kcal, 0),
      proteinG: r1(logs.reduce((s, l) => s + l.proteinG, 0)),
      fiberG: r1(logs.reduce((s, l) => s + l.fiberG, 0)),
      waterMl,
    },
    recent,
    glassMl: prefs.glassMl,
    logs,
    foods,
  };
}

const today = (tz: string) => localDate(new Date(), tz);

route('bodyGet', ['GET'], 'body', async (ctx) => {
  const tz = ctx.user.timezone;
  const { date } = ctx.queryAs(z.object({ date: IsoDate.optional() }));
  return { data: await ctx.db((db) => bodyDay(db, ctx.user.id, date ?? today(tz), tz)) };
});

route('bodyProfile', ['PUT'], 'body/profile', async (ctx) => {
  const input = await ctx.body(BodyProfilePatch);
  const tz = ctx.user.timezone;
  if (input.birthYear && input.birthYear > new Date().getFullYear()) throw badRequest('Birth year is in the future');
  const data = await ctx.db(async (db) => {
    // Create the row with defaults the first time, then apply only what was sent.
    const defaults = BodyProfileInput.parse({
      heightCm: null,
      sex: null,
      birthYear: null,
      caloriesTarget: null,
      proteinTargetG: null,
      fiberTargetG: null,
      targetWeightKg: null,
    });
    await db.query(`INSERT INTO body_profiles (user_id, activity, goal, show_bmi) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id) DO NOTHING`, [
      ctx.user.id,
      defaults.activity,
      defaults.goal,
      defaults.showBmi,
    ]);
    const { sql, values } = buildUpdate(input, PROFILE_COLS, 2);
    if (sql) await db.query(`UPDATE body_profiles SET ${sql}, updated_at = now() WHERE user_id = $1`, [ctx.user.id, ...values]);
    return bodyDay(db, ctx.user.id, today(tz), tz);
  });
  return { data };
});

/** One weight per day: logging again replaces it. */
route('bodyWeight', ['PUT'], 'body/weight', async (ctx) => {
  const input = await ctx.body(WeightInput);
  const tz = ctx.user.timezone;
  notFuture(input.date, tz);
  const data = await ctx.db(async (db) => {
    await db.query(
      `INSERT INTO weight_logs (user_id, log_date, weight_kg) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, log_date) DO UPDATE SET weight_kg = EXCLUDED.weight_kg, logged_at = now()`,
      [ctx.user.id, input.date, r1(input.weightKg)],
    );
    return bodyDay(db, ctx.user.id, input.date, tz);
  });
  return { data };
});

route('bodyWeightDelete', ['DELETE'], 'body/weight/{date}', async (ctx) => {
  const parsed = IsoDate.safeParse(ctx.params.date);
  if (!parsed.success) throw badRequest('Invalid date');
  const date = parsed.data;
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM weight_logs WHERE log_date = $1 RETURNING id', [date])).length) throw notFound('Weight');
    return bodyDay(db, ctx.user.id, date, tz);
  });
  return { data };
});

// ---------- my foods ----------
async function insertFood(db: Db, userId: string, f: z.infer<typeof FoodInput>) {
  // The same name again (e.g. a starter food logged twice) reuses your existing food.
  const existing = await db.one<{ id: string }>('SELECT id FROM foods WHERE lower(name) = lower($1) AND NOT archived ORDER BY created_at LIMIT 1', [f.name]);
  if (existing && f.source) return existing.id;
  return (await db.one<{ id: string }>(
    'INSERT INTO foods (user_id, name, portion, emoji, kcal, protein_g, fiber_g, source) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
    [userId, f.name, f.portion ?? null, f.emoji ?? null, f.kcal, r1(f.proteinG), r1(f.fiberG), f.source ?? null],
  ))!.id;
}

/** Log one food (saved, or new — saved to your foods unless save is false) to a meal. */
async function logFood(db: Db, userId: string, date: string, meal: string, item: { servings: number; foodId?: string; food?: z.infer<typeof FoodInput> }, save: boolean) {
  let food: { id: string | null; name: string; emoji: string | null; kcal: number; protein_g: number; fiber_g: number };
  if (item.foodId) {
    const f = await db.one<typeof food>('SELECT id, name, emoji, kcal, protein_g, fiber_g FROM foods WHERE id = $1', [item.foodId]);
    if (!f) throw notFound('Food');
    food = f;
  } else {
    const f = item.food!;
    const id = save ? await insertFood(db, userId, f) : null;
    food = { id, name: f.name, emoji: f.emoji ?? null, kcal: f.kcal, protein_g: f.proteinG, fiber_g: f.fiberG };
  }
  const s = item.servings;
  await db.query(
    'INSERT INTO food_logs (user_id, log_date, meal, food_id, name, emoji, servings, kcal, protein_g, fiber_g) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
    [userId, date, meal, food.id, food.name, food.emoji, s, Math.round(food.kcal * s), r1(food.protein_g * s), r1(food.fiber_g * s)],
  );
}

route('foodsCreate', ['POST'], 'foods', async (ctx) => {
  const input = await ctx.body(FoodInput);
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    await insertFood(db, ctx.user.id, input);
    return bodyDay(db, ctx.user.id, today(tz), tz);
  });
  return { status: 201, data };
});

/** Editing a food changes future logs only; past logs keep their own numbers. */
route('foodsUpdate', ['PUT'], 'foods/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(FoodPatch);
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    const { sql, values } = buildUpdate(input, FOOD_COLS, 2);
    if (sql && !(await db.query(`UPDATE foods SET ${sql} WHERE id = $1 RETURNING id`, [id, ...values])).length) throw notFound('Food');
    return bodyDay(db, ctx.user.id, today(tz), tz);
  });
  return { data };
});

route('foodsDelete', ['DELETE'], 'foods/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM foods WHERE id = $1 RETURNING id', [id])).length) throw notFound('Food');
    return bodyDay(db, ctx.user.id, today(tz), tz);
  });
  return { data };
});

// ---------- food log ----------
route('foodLogsCreate', ['POST'], 'food-logs', async (ctx) => {
  const input = await ctx.body(FoodLogInput);
  const tz = ctx.user.timezone;
  notFuture(input.date, tz);
  const data = await ctx.db(async (db) => {
    await logFood(db, ctx.user.id, input.date, input.meal, input, input.save);
    return bodyDay(db, ctx.user.id, input.date, tz);
  });
  return { status: 201, data };
});

/** Log a whole checked meal at once (what "Describe it" found). All or nothing. */
route('foodLogsBatch', ['POST'], 'food-logs/batch', async (ctx) => {
  const input = await ctx.body(FoodLogBatchInput);
  const tz = ctx.user.timezone;
  notFuture(input.date, tz);
  const data = await ctx.db(async (db) => {
    for (const item of input.items) await logFood(db, ctx.user.id, input.date, input.meal, item, input.save);
    return bodyDay(db, ctx.user.id, input.date, tz);
  });
  return { status: 201, data };
});

// ---------- describe it ----------
/** AI-estimated foods per person per day (cache hits are free). */
export const AI_FOODS_PER_DAY = 30;

const AiItems = z.object({
  items: z.array(
    z.object({
      query: z.string().max(200),
      name: z.string().min(1).max(80),
      portion: z.string().max(60).nullable().optional(),
      kcal: z.number().min(0).max(3000),
      protein_g: z.number().min(0).max(200),
      fiber_g: z.number().min(0).max(100),
      emoji: z.string().max(16).nullable().optional(),
    }),
  ).max(30),
});
type AiItem = z.infer<typeof AiItems>['items'][number];

const ESTIMATE_PROMPT = `You estimate nutrition for foods as they are usually eaten in Indian homes, unless the text says otherwise.
For each food in the list, give ONE regular household portion (like "1 roti", "1 katori (150 g)", "1 cup", "1 glass (200 ml)", "1 piece") and the kcal, protein_g and fiber_g for that one portion.
Assume a typical home recipe with moderate oil. Do not add foods that are not in the list. Use whole numbers for kcal and one decimal for grams.
If an entry is not a food or drink, set name to "not a food" and all numbers to 0.
Reply only with JSON: {"items":[{"query":"<the entry exactly as given>","name":"<short food name>","portion":"<portion>","kcal":0,"protein_g":0,"fiber_g":0,"emoji":"<one emoji>"}]}`;

route('foodEstimate', ['POST'], 'food-estimate', async (ctx) => {
  const { text } = await ctx.body(FoodEstimateInput);
  const tz = ctx.user.timezone;
  const parsed = splitFoods(text).map(parseItem);
  if (!parsed.length) throw badRequest('Describe what you ate, e.g. "2 rotis, dal and curd"');

  const data = await ctx.db(async (db): Promise<FoodEstimate> => {
    const mine = camelAll<Food>(await db.query('SELECT id, name, portion, emoji, kcal, protein_g, fiber_g, archived, source, 0 AS uses FROM foods WHERE NOT archived'));
    const items: FoodEstimateItem[] = parsed.map((p) => {
      const own = matchFood(p.name, mine);
      if (own) return { text: p.text, name: own.name, portion: own.portion, emoji: own.emoji, servings: servingsFor(p, own.portion), kcal: own.kcal, proteinG: own.proteinG, fiberG: own.fiberG, match: 'my-food', foodId: own.id, source: own.source };
      const s = matchFood(p.name, STARTER_FOODS);
      if (s) return { text: p.text, name: s.name, portion: s.portion, emoji: s.emoji, servings: servingsFor(p, s.portion), kcal: s.kcal, proteinG: s.proteinG, fiberG: s.fiberG, match: 'starter', foodId: null, source: s.source };
      return { text: p.text, name: p.name.charAt(0).toUpperCase() + p.name.slice(1), portion: null, emoji: null, servings: p.servings, kcal: 0, proteinG: 0, fiberG: 0, match: 'none', foodId: null, source: null };
    });

    const missing = items.filter((i) => i.match === 'none');
    const { start } = dayRangeUtc(localDate(new Date(), tz), tz);
    const usedToday = (await db.one<{ n: number }>('SELECT count(*)::int AS n FROM food_estimates WHERE created_at >= $1', [start]))!.n;
    let remaining = Math.max(0, AI_FOODS_PER_DAY - usedToday);
    let used = false;
    let note: string | null = null;

    if (missing.length) {
      // Cached estimates first: the same description never costs twice.
      const keyOf = (i: FoodEstimateItem) => normaliseFood(parsed[items.indexOf(i)]!.name).slice(0, 200);
      const cached = await db.query<{ query: string; result: AiItem }>('SELECT query, result FROM food_estimates WHERE query = ANY($1)', [missing.map(keyOf)]);
      const apply = (i: FoodEstimateItem, r: AiItem) => {
        if (r.name === 'not a food') return;
        Object.assign(i, { name: r.name, portion: r.portion ?? null, emoji: r.emoji ?? null, kcal: Math.round(r.kcal), proteinG: r1(r.protein_g), fiberG: r1(r.fiber_g), match: 'ai', source: 'AI estimate' });
      };
      for (const i of missing) {
        const hit = cached.find((c) => c.query === keyOf(i));
        if (hit) apply(i, hit.result);
      }
      const ask = missing.filter((i) => i.match === 'none').slice(0, remaining);
      if (ask.length && !aiConfigured()) {
        note = "AI estimates need Azure OpenAI, which isn't set up here (AZURE_OPENAI_ENDPOINT). Pick a food from the list or enter its numbers.";
      } else if (ask.length) {
        const res = await chatJson<unknown>(ESTIMATE_PROMPT, JSON.stringify(ask.map((i) => parsed[items.indexOf(i)]!.name)), { userId: ctx.user.id, feature: 'food_estimate', maxTokens: 600 });
        const ok = AiItems.safeParse(res);
        if (!ok.success) note = "Couldn't get an estimate just now. Enter the numbers, or try again in a moment.";
        else {
          used = true;
          for (const i of ask) {
            const key = keyOf(i);
            const r = ok.data.items.find((x) => normaliseFood(x.query) === key) ?? ok.data.items[ask.indexOf(i)];
            if (!r) continue;
            apply(i, r);
            await db.query('INSERT INTO food_estimates (user_id, query, result) VALUES ($1,$2,$3) ON CONFLICT (user_id, query) DO NOTHING', [ctx.user.id, key, JSON.stringify(r)]);
            remaining = Math.max(0, remaining - 1);
          }
        }
      }
      if (missing.some((i) => i.match === 'none') && !note && remaining === 0) note = `That's today's ${AI_FOODS_PER_DAY} AI estimates. Enter the numbers for the rest, or pick from the list.`;
    }
    return { items, ai: { available: aiConfigured(), used, remainingToday: remaining, note } };
  });
  return { data };
});

/** Change servings (numbers scale with it) or move to another meal. */
route('foodLogsUpdate', ['PUT'], 'food-logs/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(FoodLogPatch);
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    const row = await db.one<{ log_date: string; servings: number; kcal: number; protein_g: number; fiber_g: number }>('SELECT log_date, servings, kcal, protein_g, fiber_g FROM food_logs WHERE id = $1', [id]);
    if (!row) throw notFound('Food log');
    const s = input.servings ?? row.servings;
    const k = s / row.servings;
    await db.query('UPDATE food_logs SET servings = $2, meal = coalesce($3, meal), kcal = $4, protein_g = $5, fiber_g = $6 WHERE id = $1', [
      id,
      s,
      input.meal ?? null,
      Math.round(row.kcal * k),
      r1(row.protein_g * k),
      r1(row.fiber_g * k),
    ]);
    return bodyDay(db, ctx.user.id, row.log_date, tz);
  });
  return { data };
});

route('foodLogsDelete', ['DELETE'], 'food-logs/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    const row = await db.one<{ log_date: string }>('DELETE FROM food_logs WHERE id = $1 RETURNING log_date', [id]);
    if (!row) throw notFound('Food log');
    return bodyDay(db, ctx.user.id, row.log_date, tz);
  });
  return { data };
});
