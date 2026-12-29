import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ArrowRight, Check, Mic, Send, Square, X } from 'lucide-react';
import type { AssistantResponse } from '@lp/shared';
import { api, ApiError } from '@/lib/api';
import { useUi } from '@/lib/store';
import { useMe, useInvalidate } from '@/hooks/useMe';
import { Button, Switch } from '@/components/ui';
import { cn } from '@/lib/cn';
import { availableEngine, listen, preloadSpeech, type Listening } from './speech';

interface Msg {
  id: number;
  from: 'user' | 'bot';
  text: string;
  res?: AssistantResponse;
  state?: 'pending' | 'confirmed' | 'cancelled';
  /** Batch items the user unticked. */
  skipped?: number[];
}

const EXAMPLES = ['I want to stretch after evening tea', 'Remind me to take my tablet at 9 PM', 'I spent 250 on groceries', 'How much did I spend this month?','I slept at 11 PM and woke up at 7 AM', 'Plan my day tomorrow', 'What did I do last Monday?', 'Show me my pending tasks'];

let nextId = 1;

export function AssistantPanel() {
  const { assistantOpen, setAssistantOpen } = useUi();
  const me = useMe();
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [listening, setListening] = useState<Listening | null>(null);
  const [interim, setInterim] = useState('');
  const [micReady, setMicReady] = useState(false);
  const [context, setContext] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const engine = availableEngine(me.data?.capabilities.speech);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [msgs, interim]);
  useEffect(() => {
    if (!assistantOpen) listening?.stop();
    else preloadSpeech(engine);
  }, [assistantOpen, listening, engine]);

  const push = (m: Omit<Msg, 'id'>) => setMsgs((xs) => [...xs, { ...m, id: nextId++ }]);
  const refreshAll = () => invalidate(['tasks'], ['reminders'], ['events'], ['water'], ['sleep'], ['notifications'], ['money'], ['habits'], ['diary']);

  const handle = (res: AssistantResponse) => {
    push({ from: 'bot', text: res.message, res, state: res.kind === 'confirm' ? 'pending' : undefined });
    setContext(res.kind === 'clarify' ? ((res.data as { context?: string })?.context ?? null) : null);
    if (res.kind === 'done' || res.kind === 'navigate') refreshAll();
    if (res.kind === 'navigate' && res.navigateTo) {
      navigate(res.navigateTo);
      setTimeout(() => setAssistantOpen(false), res.message.length > 120 ? 2200 : 900);
    }
  };

  const toggleItem = (m: Msg, idx: number) =>
    setMsgs((xs) => xs.map((x) => (x.id === m.id ? { ...x, skipped: x.skipped?.includes(idx) ? x.skipped.filter((i) => i !== idx) : [...(x.skipped ?? []), idx] } : x)));

  const send = async (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    // Still working on the last request: keep these words in the box instead of losing them.
    if (busyRef.current) return setText(t);
    busyRef.current = true;
    push({ from: 'user', text: t });
    setText('');
    setBusy(true);
    try {
      handle(await api.post<AssistantResponse>('/assistant/command', { text: t, ...(context ? { context } : {}) }));
    } catch (e) {
      push({ from: 'bot', text: e instanceof ApiError ? e.message : 'Something went wrong. Please try again.' });
      setText((now) => now || t); // nothing has to be said or typed twice
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const confirm = async (m: Msg, ok: boolean) => {
    setMsgs((xs) => xs.map((x) => (x.id === m.id ? { ...x, state: ok ? 'confirmed' : 'cancelled' } : x)));
    if (!ok) return push({ from: 'bot', text: "No problem — I didn't save anything." });
    busyRef.current = true;
    setBusy(true);
    try {
      const items = m.res!.items;
      const include = items ? items.map((_, i) => i).filter((i) => !m.skipped?.includes(i)) : undefined;
      handle(await api.post<AssistantResponse>('/assistant/confirm', { actionToken: m.res!.actionToken, ...(include ? { include } : {}) }));
    } catch (e) {
      push({ from: 'bot', text: (e as Error).message });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const voiceConsent = me.data?.consents?.find((c) => c.purpose === 'voice')?.granted ?? false;
  const aiConsent = me.data?.consents?.find((c) => c.purpose === 'ai_assistant')?.granted ?? false;
  const [aiBusy, setAiBusy] = useState(false);
  const setAiConsent = async (granted: boolean) => {
    if (aiBusy) return;
    setAiBusy(true);
    try {
      await api.put('/me/consents', { consents: { ai_assistant: granted }, source: 'settings' });
      await invalidate(['me'], ['me', 'consents']);
      push({ from: 'bot', text: granted ? 'AI assistant is on.' : 'AI assistant is off. I will use non-AI fallbacks where possible.' });
    } catch (e) {
      push({ from: 'bot', text: (e as Error).message });
    } finally {
      setAiBusy(false);
    }
  };
  const mic = async () => {
    if (listening) return listening.stop();
    if (!voiceConsent) {
      push({ from: 'bot', text: 'Voice consent is off. Turn on Voice dictation in Settings > Privacy choices to use the mic. Voice audio is processed by Azure Speech or your browser vendor.' });
      return;
    }
    setInterim('');
    setMicReady(false);
    const l = listen(engine, setInterim, () => setMicReady(true));
    setListening(l);
    try {
      const heard = await l.result;
      setInterim('');
      await send(heard);
    } catch (e) {
      setInterim('');
      push({ from: 'bot', text: (e as Error).message });
    } finally {
      setListening(null);
    }
  };

  return (
    <AnimatePresence>
      {assistantOpen && (
        <motion.div className="fixed inset-0 z-[55] flex items-end justify-end sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={() => setAssistantOpen(false)} />
          <motion.section
            role="dialog"
            aria-label="AI assistant"
            initial={{ y: 60, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ type: 'spring', damping: 26, stiffness: 300 }}
            className="relative flex h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-border bg-bg shadow-2xl sm:h-[640px] sm:max-w-md sm:rounded-3xl"
          >
            <header className="hero-gradient flex items-center justify-between px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <img src="/mascot.svg" alt="Vune" className="h-11 w-11 rounded-full bg-white object-contain" />
                <div>
                  <p className="font-display font-bold [text-shadow:0_1px_2px_rgba(0,0,0,.2)]">Vune · your assistant</p>
                  <p className="text-[11px] opacity-90">{me.data?.capabilities.ai ? 'Azure OpenAI' : 'Offline parser'} · {engine === 'azure' ? 'Azure Speech' : engine === 'browser' ? 'Browser voice' : 'Text only'}</p>
                </div>
              </div>
              <button onClick={() => setAssistantOpen(false)} aria-label="Close assistant" className="cursor-pointer rounded-lg p-1.5 hover:bg-white/20">
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3">
              <div>
                <p className="text-sm font-semibold">AI assistant</p>
                <p className="text-xs text-muted">{aiConsent ? 'On — Azure OpenAI may process your requests.' : 'Off — non-AI fallbacks only.'}</p>
              </div>
              <Switch label="AI assistant" checked={aiConsent} onChange={setAiConsent} />
            </div>

            <div className="scroll-thin flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
              {msgs.length === 0 && (
                <div className="py-4 text-center">
                  <img src="/mascot.svg" alt="Vune, the Dayvune bird" className="mx-auto mb-2 h-24 w-24 object-contain" />
                  <p className="font-display text-lg font-bold">Hi {me.data?.profile.displayName ?? 'there'} 👋</p>
                  <p className="mt-1 text-sm text-muted">Tap the mic or type. I'll always ask before saving anything important.</p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {EXAMPLES.map((e) => (
                      <button key={e} onClick={() => send(e)} className="cursor-pointer rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:border-primary">
                        {e}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {msgs.map((m) => (
                <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cn('flex', m.from === 'user' ? 'justify-end' : 'justify-start')}>
                  <div className={cn('max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-sm', m.from === 'user' ? 'rounded-br-md bg-primary text-on-primary' : 'rounded-bl-md border border-border bg-surface')}>
                    {m.text}
                    {m.res?.preview && (
                      <div className="mt-2 rounded-xl bg-surface-2 p-3">
                        <p className="text-xs font-bold uppercase tracking-wide text-primary">{m.res.preview.title}</p>
                        <dl className="mt-1.5 space-y-1">
                          {m.res.preview.fields.map((f) => (
                            <div key={f.label} className="flex gap-2 text-xs">
                              <dt className="w-20 shrink-0 text-muted">{f.label}</dt>
                              <dd className="font-semibold">{f.value}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    )}
                    {m.res?.items && (
                      <ul className="mt-2 space-y-2" aria-label="Items to save">
                        {m.res.items.map((it, idx) => {
                          const on = !m.skipped?.includes(idx);
                          const name = it.fields[0]?.value ?? it.title;
                          return (
                            <li key={idx} className={cn('rounded-xl bg-surface-2 p-3 transition', !on && 'opacity-50')}>
                              <label className="flex cursor-pointer items-start gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={on}
                                  disabled={m.state !== 'pending'}
                                  onChange={() => toggleItem(m, idx)}
                                  aria-label={`Include ${name}`}
                                  className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                                />
                                <span className="min-w-0 flex-1">
                                  <span className={cn('block font-semibold', !on && 'line-through')}>{name}</span>
                                  <span className="mt-0.5 block text-xs text-muted">
                                    {it.title}
                                    {it.fields.slice(1).filter((f) => f.value !== 'No due date' && f.value !== 'medium' && f.value !== 'Does not repeat' && f.value !== 'None').map((f) => ` · ${f.value}`).join('')}
                                  </span>
                                  {it.warnings.map((w) => (
                                    <span key={w} className="mt-1 flex items-start gap-1 text-xs font-medium text-warning">
                                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /> {w}
                                    </span>
                                  ))}
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {m.res?.warnings?.map((w) => (
                      <p key={w} className="mt-2 flex items-start gap-1.5 text-xs font-medium text-warning">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}
                      </p>
                    ))}
                    {m.state === 'pending' && (
                      <div className="mt-3 flex gap-2">
                        <Button size="sm" onClick={() => confirm(m, true)} disabled={busy || (!!m.res?.items && (m.skipped?.length ?? 0) >= m.res.items.length)}>
                          <Check className="h-3.5 w-3.5" />{' '}
                          {m.res?.items
                            ? `Save ${m.res.items.length - (m.skipped?.length ?? 0)} of ${m.res.items.length}`
                            : m.res?.warnings?.length
                              ? 'Save anyway'
                              : 'Confirm'}
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => confirm(m, false)}>
                          Cancel
                        </Button>
                      </div>
                    )}
                    {m.state === 'confirmed' && <p className="mt-2 text-[11px] text-muted">Confirmed</p>}
                    {m.state === 'cancelled' && <p className="mt-2 text-[11px] text-muted">Cancelled</p>}
                    {m.res?.navigateTo && m.res.kind !== 'navigate' && (
                      <button
                        onClick={() => {
                          navigate(m.res!.navigateTo!);
                          setAssistantOpen(false);
                        }}
                        className="mt-2 flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary"
                      >
                        Open <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </motion.div>
              ))}
              {(busy || interim) && (
                <div className="flex justify-start">
                  <div className="rounded-2xl rounded-bl-md border border-border bg-surface px-3.5 py-2.5 text-sm text-muted">{interim ? `“${interim}”` : 'Thinking…'}</div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            {listening && (
              <div className="flex flex-col items-center gap-2 border-t border-border py-4" aria-live="assertive">
                <div className="flex h-10 items-end gap-1">
                  {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                    <motion.span key={i} className="w-1.5 rounded-full bg-primary" animate={{ height: [8, 32, 12, 26, 8] }} transition={{ duration: 1, repeat: Infinity, delay: i * 0.1 }} />
                  ))}
                </div>
                <p className="text-xs font-semibold text-primary">{micReady ? "Listening… pause if you like, and tap stop when you're done" : 'Getting the mic ready…'}</p>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(text);
              }}
              className="flex items-center gap-2 border-t border-border bg-surface/80 p-3 backdrop-blur-[12px]"
            >
              {engine !== 'none' && (
                <Button type="button" size="icon" variant={listening ? 'danger' : 'gradient'} onClick={mic} aria-label={listening ? 'Stop listening' : 'Speak'} className="rounded-full">
                  {listening ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
                </Button>
              )}
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={context ? 'Your answer…' : 'Type a request…'}
                aria-label="Message"
                className="h-11 min-w-0 flex-1 rounded-full border border-border bg-surface-2 px-4 text-sm outline-none focus:border-primary"
              />
              <Button type="submit" size="icon" className="rounded-full" disabled={!text.trim() || busy} aria-label="Send">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
