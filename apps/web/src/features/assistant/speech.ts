/**
 * Speech-to-text with graceful fallback:
 *   1. Azure AI Speech (token issued by /api/speech/token — no key in the browser)
 *   2. Browser Web Speech API (Chrome/Edge/Safari)
 *   3. none → the UI offers text input only
 */
import { api } from '@/lib/api';

export type SpeechEngine = 'azure' | 'browser' | 'none';

interface BrowserRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> & { length: number } }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function browserCtor(): (new () => BrowserRecognition) | null {
  const w = window as unknown as { SpeechRecognition?: new () => BrowserRecognition; webkitSpeechRecognition?: new () => BrowserRecognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function availableEngine(serverSpeech: 'azure' | 'browser' | undefined): SpeechEngine {
  if (serverSpeech === 'azure') return 'azure';
  return browserCtor() ? 'browser' : 'none';
}

export interface Listening {
  stop: () => void;
  result: Promise<string>;
}

const FRIENDLY: Record<string, string> = {
  'not-allowed': 'Microphone access was blocked. Allow it in your browser settings, or type instead.',
  'no-speech': "I didn't hear anything. Try again, or type your request.",
  'audio-capture': 'No microphone was found. You can type instead.',
  network: 'Speech recognition needs a network connection.',
};

type Sdk = typeof import('microsoft-cognitiveservices-speech-sdk');
type Warm = { token: string; region: string; sdk: Sdk };
// Preloaded when the assistant opens, so tapping the mic starts capturing immediately
// instead of losing the first words while the SDK + token load.
let azureWarm: { at: number; ready: Promise<Warm> } | null = null;
/** Tokens last 10 minutes and the server may hand out one that is already 8 minutes old. */
const TOKEN_FRESH_MS = 90_000;
function warmAzure(): Promise<Warm> {
  if (azureWarm && Date.now() - azureWarm.at < TOKEN_FRESH_MS) return azureWarm.ready;
  const ready = Promise.all([api.get<{ token: string; region: string }>('/speech/token'), import('microsoft-cognitiveservices-speech-sdk')]).then(([{ token, region }, sdk]) => ({ token, region, sdk }));
  const mine = { at: Date.now(), ready };
  azureWarm = mine;
  ready.catch(() => {
    if (azureWarm === mine) azureWarm = null;
  });
  return ready;
}
export function preloadSpeech(engine: SpeechEngine): void {
  if (engine === 'azure') void warmAzure().catch(() => {});
}

/** Many phones and laptops in India are set to US English, which mishears Indian names and accents. */
export function speechLang(language = navigator.language, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  if (!language) return 'en-IN';
  return /^en(-US)?$/i.test(language) && /^Asia\/(Kolkata|Calcutta)$/.test(timeZone) ? 'en-IN' : language;
}

const join = (...parts: string[]) => parts.map((p) => p.trim()).filter(Boolean).join(' ');
/** How long to wait, after "stop", for the last words to come back from the recogniser. */
const LAST_WORDS_MS = 2_500;

export function listen(engine: SpeechEngine, onInterim?: (text: string) => void, onReady?: () => void): Listening {
  if (engine === 'azure') return listenAzure(onInterim, onReady);
  const Ctor = browserCtor();
  if (!Ctor) return { stop: () => {}, result: Promise.reject(new Error('Voice input is not supported in this browser. Please type instead.')) };
  return listenBrowser(Ctor, onInterim, onReady);
}

function listenAzure(onInterim?: (text: string) => void, onReady?: () => void): Listening {
  let stopped = false;
  let stopFn: () => void = () => {
    stopped = true;
  };
  const result = (async () => {
    const { token, region, sdk } = await warmAzure();
    if (stopped) throw new Error(FRIENDLY['no-speech']);
    const cfg = sdk.SpeechConfig.fromAuthorizationToken(token, region);
    cfg.speechRecognitionLanguage = speechLang();
    // Give the speaker time to start, and don't end the sentence at every short pause.
    cfg.setProperty(sdk.PropertyId.SpeechServiceConnection_InitialSilenceTimeoutMs, '8000');
    cfg.setProperty(sdk.PropertyId.Speech_SegmentationSilenceTimeoutMs, '1500');
    const rec = new sdk.SpeechRecognizer(cfg, sdk.AudioConfig.fromDefaultMicrophoneInput());
    return new Promise<string>((resolve, reject) => {
      const parts: string[] = [];
      let saying = ''; // heard, but not finalised yet
      let settled = false;
      const settle = (error?: string) => {
        if (settled) return;
        settled = true;
        rec.close();
        const text = join(...parts, saying);
        if (text) resolve(text);
        else reject(new Error(error ?? FRIENDLY['no-speech']));
      };
      const failed = (detail?: string) => settle(detail?.includes('1006') ? FRIENDLY['not-allowed'] : 'Speech recognition failed. Please type instead.');
      stopFn = () => {
        if (stopped) return;
        stopped = true;
        // Stopping flushes the words still being processed; keep them instead of cutting them off.
        rec.stopContinuousRecognitionAsync(() => settle(), () => settle());
        setTimeout(settle, LAST_WORDS_MS);
      };
      rec.sessionStarted = () => onReady?.();
      rec.recognizing = (_s, e) => {
        saying = e.result.text;
        onInterim?.(join(...parts, saying));
      };
      rec.recognized = (_s, e) => {
        if (e.result.reason !== sdk.ResultReason.RecognizedSpeech || !e.result.text) return;
        parts.push(e.result.text);
        saying = '';
        onInterim?.(join(...parts));
      };
      rec.canceled = (_s, e) => (e.reason === sdk.CancellationReason.Error ? failed(e.errorDetails) : settle());
      rec.sessionStopped = () => settle();
      rec.startContinuousRecognitionAsync(() => {}, (err) => failed(String(err)));
    });
  })();
  return { stop: () => stopFn(), result };
}

/** Browsers end a session by themselves after a pause. Keep going until the person taps stop. */
const MAX_SILENT_SESSIONS = 2;

function listenBrowser(Ctor: new () => BrowserRecognition, onInterim?: (text: string) => void, onReady?: () => void): Listening {
  let before = ''; // everything heard in earlier sessions
  let current = '';
  let stopped = false;
  let silent = 0;
  let error: string | null = null;
  let rec: BrowserRecognition;
  const result = new Promise<string>((resolve, reject) => {
    const finish = () => {
      const text = join(before, current);
      if (text) resolve(text);
      else reject(new Error(error ?? FRIENDLY['no-speech']));
    };
    const session = () => {
      rec = new Ctor();
      rec.lang = speechLang();
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        let text = '';
        for (let i = 0; i < e.results.length; i++) {
          const t = e.results[i]![0]!.transcript.trim();
          // Chrome on Android repeats the whole sentence so far in each new result.
          text = text && t.toLowerCase().startsWith(text.toLowerCase()) ? t : join(text, t);
        }
        current = text;
        onInterim?.(join(before, current));
      };
      rec.onerror = (e) => {
        if (e.error === 'no-speech' || e.error === 'aborted') return; // onend decides what happens next
        error = FRIENDLY[e.error] ?? (e.error === 'service-not-allowed' ? FRIENDLY['not-allowed']! : 'Speech recognition failed. Please type instead.');
      };
      rec.onend = () => {
        silent = current ? 0 : silent + 1;
        if (stopped || error || silent >= MAX_SILENT_SESSIONS) return finish();
        before = join(before, current);
        current = '';
        try {
          session();
        } catch {
          finish();
        }
      };
      rec.start();
    };
    session();
  });
  onReady?.();
  return {
    stop: () => {
      stopped = true;
      rec.stop();
    },
    result,
  };
}
