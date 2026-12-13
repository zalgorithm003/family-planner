import { getPrefs } from '../state/session';

let ctx: AudioContext | null = null;

function tone(freq: number, start: number, duration: number, volume = 0.06): void {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, ctx.currentTime + start);
  gain.gain.linearRampToValueAtTime(volume, ctx.currentTime + start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + duration + 0.02);
}

/** Tiny synthesised effects — no audio assets to ship or cache. */
export function play(effect: 'check' | 'uncheck' | 'reward' | 'error'): void {
  if (!getPrefs().sound) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    if (effect === 'check') {
      tone(660, 0, 0.12);
      tone(880, 0.08, 0.16);
    } else if (effect === 'uncheck') tone(420, 0, 0.1);
    else if (effect === 'reward') [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, 0.07));
    else tone(200, 0, 0.25, 0.08);
  } catch {
    /* audio unavailable */
  }
}
