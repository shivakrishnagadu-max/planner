import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({ last: null as any }));
vi.mock('microsoft-cognitiveservices-speech-sdk', () => {
  class SpeechRecognizer {
    close = vi.fn();
    stopped: (() => void) | null = null;
    constructor(public cfg: any) {
      sdk.last = this;
    }
    startContinuousRecognitionAsync(ok: () => void) {
      ok();
    }
    stopContinuousRecognitionAsync(ok: () => void) {
      this.stopped = ok;
    }
  }
  return {
    SpeechRecognizer,
    SpeechConfig: { fromAuthorizationToken: () => ({ setProperty: vi.fn() }) },
    AudioConfig: { fromDefaultMicrophoneInput: () => ({}) },
    PropertyId: {},
    ResultReason: { RecognizedSpeech: 3 },
    CancellationReason: { Error: 0 },
  };
});
vi.mock('@/lib/api', () => ({ api: { get: vi.fn(async () => ({ token: 't', region: 'r' })) } }));
import { listen, speechLang } from '@/features/assistant/speech';

describe('Azure voice', () => {
  const start = async () => {
    sdk.last = null;
    const l = listen('azure');
    await vi.waitFor(() => expect(sdk.last).not.toBeNull());
    return { l, rec: sdk.last };
  };
  const final = (text: string) => [null, { result: { reason: 3, text } }] as const;
  const partial = (text: string) => [null, { result: { text } }] as const;

  it('waits for the last words after stop', async () => {
    const { l, rec } = await start();
    rec.recognized(...final('Remind me to call mom at 6 PM.'));
    rec.recognizing(...partial('and I spent'));
    l.stop();
    rec.recognized(...final('And I spent 250 on groceries.'));
    rec.stopped();
    await expect(l.result).resolves.toBe('Remind me to call mom at 6 PM. And I spent 250 on groceries.');
  });

  it('keeps words that were heard but never finalised, even when the connection drops', async () => {
    const { l, rec } = await start();
    rec.recognized(...final('Buy milk.'));
    rec.recognizing(...partial('call the bank'));
    rec.canceled(null, { reason: 0, errorDetails: 'network' });
    await expect(l.result).resolves.toBe('Buy milk. call the bank');
  });

  it('says so when nothing was heard', async () => {
    const { l, rec } = await start();
    l.stop();
    rec.stopped();
    await expect(l.result).rejects.toThrow("I didn't hear anything");
  });
});

describe('browser voice', () => {
  const sessions: any[] = [];
  beforeEach(() => {
    sessions.length = 0;
    (window as any).SpeechRecognition = class {
      constructor() {
        sessions.push(this);
      }
      start() {}
      stop() {
        (this as any).onend();
      }
    };
  });
  afterEach(() => delete (window as any).SpeechRecognition);
  const hear = (...said: string[]) => sessions.at(-1).onresult({ results: said.map((transcript) => [{ transcript }]) });

  it('keeps listening through a pause and joins everything', async () => {
    const l = listen('browser');
    hear('remind me to call mom at 6 pm');
    sessions[0].onend(); // the browser gives up during a pause
    expect(sessions).toHaveLength(2);
    hear('and I spent 250', 'on groceries');
    l.stop();
    await expect(l.result).resolves.toBe('remind me to call mom at 6 pm and I spent 250 on groceries');
  });

  it('does not double words on phones that repeat the sentence so far', async () => {
    const l = listen('browser');
    hear('buy', 'buy milk', 'buy milk today');
    l.stop();
    await expect(l.result).resolves.toBe('buy milk today');
  });

  it('turns itself off after a long silence, and stops when the mic is blocked', async () => {
    const quiet = listen('browser');
    sessions.at(-1).onend();
    sessions.at(-1).onend();
    await expect(quiet.result).rejects.toThrow("I didn't hear anything");
    const blocked = listen('browser');
    sessions.at(-1).onerror({ error: 'not-allowed' });
    sessions.at(-1).onend();
    await expect(blocked.result).rejects.toThrow('Microphone access was blocked');
  });
});

it('uses Indian English on devices in India left on US English', () => {
  expect(speechLang('en-US', 'Asia/Calcutta')).toBe('en-IN');
  expect(speechLang('en-US', 'America/New_York')).toBe('en-US');
  expect(speechLang('hi-IN', 'Asia/Kolkata')).toBe('hi-IN');
});
