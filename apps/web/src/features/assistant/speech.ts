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

export function listen(engine: SpeechEngine, onInterim?: (text: string) => void): Listening {
  const lang = navigator.language || 'en-US';
  if (engine === 'azure') {
    let recognizer: { stopContinuousRecognitionAsync?: () => void; close: () => void } | null = null;
    const result = (async () => {
      const [{ token, region }, sdk] = await Promise.all([
        api.get<{ token: string; region: string }>('/speech/token'),
        import('microsoft-cognitiveservices-speech-sdk'),
      ]);
      const cfg = sdk.SpeechConfig.fromAuthorizationToken(token, region);
      cfg.speechRecognitionLanguage = lang;
      const rec = new sdk.SpeechRecognizer(cfg, sdk.AudioConfig.fromDefaultMicrophoneInput());
      recognizer = rec;
      rec.recognizing = (_s, e) => onInterim?.(e.result.text);
      return new Promise<string>((resolve, reject) => {
        rec.recognizeOnceAsync(
          (r) => {
            rec.close();
            if (r.reason === sdk.ResultReason.RecognizedSpeech && r.text) resolve(r.text);
            else reject(new Error(FRIENDLY['no-speech']));
          },
          (err) => {
            rec.close();
            reject(new Error(typeof err === 'string' && err.includes('1006') ? FRIENDLY['not-allowed'] : 'Speech recognition failed. Please type instead.'));
          },
        );
      });
    })();
    return { stop: () => recognizer?.close(), result };
  }
  const Ctor = browserCtor();
  if (!Ctor) return { stop: () => {}, result: Promise.reject(new Error('Voice input is not supported in this browser. Please type instead.')) };
  const rec = new Ctor();
  rec.lang = lang;
  rec.interimResults = true;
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
  return { stop: () => rec.stop(), result };
}
