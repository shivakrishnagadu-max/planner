/**
 * Focus sounds, synthesised with the Web Audio API — no audio files to download or license.
 * Browsers only allow audio after a user gesture, so `unlock()` is called from the Start button.
 */
export type SoundName = 'start' | 'bell' | 'chime' | 'bowl' | 'gong' | 'softGong' | 'softBell' | 'sandDone' | 'sprout' | 'bloom' | 'tick' | 'fanfare' | 'wilt';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let volume = 0.7;

function audio() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
  }
  return ctx;
}

/** Call from a click/tap so later sounds are allowed to play. */
export function unlock() {
  const a = audio();
  if (a && a.state === 'suspended') void a.resume();
}

export function setVolume(v: number) {
  volume = Math.max(0, Math.min(1, v));
  if (master) master.gain.value = volume;
}

/** One sine/triangle partial with an attack/decay envelope. */
function partial(freq: number, at: number, dur: number, gain: number, type: OscillatorType = 'sine', attack = 0.01, glideTo?: number) {
  const a = audio();
  if (!a || !master) return;
  const t = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + Math.min(dur, 0.25));
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** A short filtered noise burst (sand settling, a clock tick). */
function noise(at: number, dur: number, gain: number, freq: number, q = 1) {
  const a = audio();
  if (!a || !master) return;
  const t = a.currentTime + at;
  const buf = a.createBuffer(1, Math.max(1, Math.floor(a.sampleRate * dur)), a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

function bell(base: number, gain: number, at = 0, decay = 1.8) {
  // Inharmonic partials give a struck-metal sound.
  [1, 2.76, 5.4, 8.93].forEach((m, i) => partial(base * m, at, decay / (i * 0.6 + 1), gain / (i * 1.8 + 1), 'sine', 0.004));
}

function bowl(base: number, gain: number, at = 0) {
  // Two slightly detuned fundamentals "beat" like a singing bowl.
  partial(base, at, 5, gain, 'sine', 0.08);
  partial(base * 1.006, at, 5, gain * 0.8, 'sine', 0.08);
  partial(base * 2.71, at, 3.2, gain * 0.35, 'sine', 0.05);
  partial(base * 5.1, at, 1.6, gain * 0.12, 'sine', 0.03);
}

function gong(base: number, gain: number, at = 0) {
  [1, 1.48, 2.15, 2.83, 3.6].forEach((m, i) => partial(base * m, at, 6 - i * 0.8, gain / (i + 1), i % 2 ? 'triangle' : 'sine', 0.02));
  noise(at, 0.25, gain * 0.25, base * 3, 0.7);
}

export function play(name: SoundName) {
  const a = audio();
  if (!a) return;
  if (a.state === 'suspended') void a.resume();
  switch (name) {
    case 'start':
      partial(660, 0, 0.35, 0.25, 'sine', 0.01);
      partial(990, 0.12, 0.6, 0.22, 'sine', 0.01);
      break;
    case 'bell': // Pomodoro: focus round over — three bright strikes
      bell(1046, 0.32, 0);
      bell(1046, 0.28, 0.45);
      bell(1318, 0.3, 0.9, 2.4);
      break;
    case 'chime': // back to work
      partial(784, 0, 0.9, 0.22);
      partial(1046, 0.18, 1.2, 0.22);
      break;
    case 'bowl': // Candle: calm start and end
      bowl(220, 0.35);
      break;
    case 'gong': // Sunset: deep work done
      gong(98, 0.45);
      break;
    case 'softGong': // Sunset: halfway
      gong(131, 0.22);
      break;
    case 'softBell': // Sunset: ten minutes of daylight left
      bell(659, 0.14, 0, 2.6);
      break;
    case 'sandDone': // Hourglass: the last grains settle, then a clear chime
      for (let i = 0; i < 6; i++) noise(i * 0.05, 0.06, 0.22 - i * 0.03, 3200, 1.4);
      bell(880, 0.3, 0.4, 2.2);
      break;
    case 'sprout': // Plant: a new stage
      partial(420, 0, 0.18, 0.2, 'sine', 0.005, 900);
      break;
    case 'bloom': // Plant: fully grown — a little bird-like chirp
      [0, 0.16, 0.32].forEach((t, i) => partial(2100 + i * 200, t, 0.12, 0.14, 'sine', 0.005, 3200 + i * 200));
      partial(1318, 0.55, 1.2, 0.18);
      partial(1760, 0.7, 1.4, 0.16);
      break;
    case 'tick':
      noise(0, 0.018, 0.12, 4200, 3);
      break;
    case 'fanfare': // Pomodoro: the whole set is done
      [523, 659, 784, 1046].forEach((f, i) => partial(f, i * 0.14, 0.7, 0.2, 'triangle', 0.01));
      bell(1046, 0.2, 0.6, 2.2);
      break;
    case 'wilt':
      partial(392, 0, 0.5, 0.18, 'sine', 0.01, 196);
      break;
  }
}
