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

// Preloaded when the assistant opens, so tapping the mic starts capturing immediately
// instead of losing the first words while the SDK + token load.
let azureWarm: Promise<{ token: string; region: string; sdk: typeof import('microsoft-cognitiveservices-speech-sdk') }> | null = null;
export function preloadSpeech(engine: SpeechEngine): void {
  if (engine !== 'azure' || azureWarm) return;
  azureWarm = Promise.all([api.get<{ token: string; region: string }>('/speech/token'), import('microsoft-cognitiveservices-speech-sdk')])
    .then(([{ token, region }, sdk]) => ({ token, region, sdk }))
    .catch((e) => { azureWarm = null; throw e; });
  void azureWarm.catch(() => {});
}

export function listen(engine: SpeechEngine, onInterim?: (text: string) => void, onReady?: () => void): Listening {
  const lang = navigator.language || 'en-IN';
  if (engine === 'azure') {
    preloadSpeech(engine);
    let stopFn: () => void = () => {};
    const result = (async () => {
      const { token, region, sdk } = await azureWarm!;
      const cfg = sdk.SpeechConfig.fromAuthorizationToken(token, region);
      cfg.speechRecognitionLanguage = lang;
      // Give the speaker time to start, and don't cut off mid-sentence pauses.
      cfg.setProperty(sdk.PropertyId.SpeechServiceConnection_InitialSilenceTimeoutMs, '8000');
      cfg.setProperty(sdk.PropertyId.SpeechServiceConnection_EndSilenceTimeoutMs, '2000');
      const rec = new sdk.SpeechRecognizer(cfg, sdk.AudioConfig.fromDefaultMicrophoneInput());
      const parts: string[] = [];
      return new Promise<string>((resolve, reject) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          rec.stopContinuousRecognitionAsync(() => rec.close(), () => rec.close());
          const text = parts.join(' ').trim();
          if (text) resolve(text);
          else reject(new Error(FRIENDLY['no-speech']));
        };
        stopFn = finish;
        rec.sessionStarted = () => onReady?.();
        rec.recognizing = (_s, e) => onInterim?.([...parts, e.result.text].join(' ').trim());
        rec.recognized = (_s, e) => {
          if (e.result.reason === sdk.ResultReason.RecognizedSpeech && e.result.text) {
            parts.push(e.result.text.trim());
            onInterim?.(parts.join(' '));
          }
        };
        rec.canceled = (_s, e) => {
          if (e.reason === sdk.CancellationReason.Error && !parts.length) {
            settled = true;
            rec.close();
            reject(new Error(e.errorDetails?.includes('1006') ? FRIENDLY['not-allowed'] : 'Speech recognition failed. Please type instead.'));
          } else finish();
        };
        rec.sessionStopped = finish;
        rec.startContinuousRecognitionAsync(() => {}, (err) => {
          settled = true;
          rec.close();
          reject(new Error(typeof err === 'string' && err.includes('1006') ? FRIENDLY['not-allowed'] : 'Speech recognition failed. Please type instead.'));
        });
      });
    })();
    return { stop: () => stopFn(), result };
  }
  const Ctor = browserCtor();
  if (!Ctor) return { stop: () => {}, result: Promise.reject(new Error('Voice input is not supported in this browser. Please type instead.')) };
  const rec = new Ctor();
  rec.lang = lang;
  rec.interimResults = true;
  (rec as { continuous?: boolean }).continuous = true;
  rec.maxAlternatives = 1;
  let finalText = '';
  const result = new Promise<string>((resolve, reject) => {
    rec.onresult = (e) => {
      let text = '';
      for (let i = 0; i < e.results.length; i++) text += e.results[i]![0]!.transcript;
      finalText = text;
      onInterim?.(text);
    };
    rec.onerror = (e) => reject(new Error(FRIENDLY[e.error] ?? 'Speech recognition failed. Please type instead.'));
    rec.onend = () => (finalText.trim() ? resolve(finalText.trim()) : reject(new Error(FRIENDLY['no-speech'])));
  });
  rec.start();
  onReady?.();
  return { stop: () => rec.stop(), result };
}
