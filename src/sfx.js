// Tiny WebAudio blips. No assets needed.
let ctx = null, muted = false;
function ac() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }
  return ctx;
}
function beep(freq, dur = 0.08, type = 'square', vol = 0.05, slide = 0) {
  if (muted) return;
  const a = ac(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), a.currentTime + dur);
  g.gain.setValueAtTime(vol, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  o.connect(g).connect(a.destination);
  o.start(); o.stop(a.currentTime + dur);
}
export const sfx = {
  shoot()   { beep(720, 0.05, 'square', 0.018, -240); },
  hit()     { beep(220, 0.05, 'sawtooth', 0.02, -60); },
  levelup() { beep(520, 0.12, 'sine', 0.06); setTimeout(() => beep(780, 0.15, 'sine', 0.06), 90); },
  death()   { beep(160, 0.4, 'sawtooth', 0.07, -120); },
  nova()    { beep(300, 0.18, 'triangle', 0.05, 200); },
  storm()   { beep(140, 0.3, 'sawtooth', 0.04, -40); },
  win()     { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.2, 'sine', 0.07), i * 120)); },
  lose()    { [400, 320, 240, 160].forEach((f, i) => setTimeout(() => beep(f, 0.22, 'sawtooth', 0.05), i * 130)); },
  toggleMute() { muted = !muted; return muted; },
};
