// Tiny WebAudio sound kit for Lantern Labyrinth: soft footsteps, a bump
// against the hedge, gem and key chimes, and a little win fanfare. Every
// sound is synthesised with oscillators — the game ships no audio files.

let context = null;
let muted = false;

/** Create (or resume) the audio context; must be called from a user gesture. */
export function unlockAudio() {
  if (!context) {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (AudioCtor) context = new AudioCtor();
  }
  if (context && context.state === 'suspended') context.resume();
}

export function setMuted(value) {
  muted = value;
}

export function isMuted() {
  return muted;
}

/** One enveloped oscillator note. */
function tone(frequency, { type = 'sine', duration = 0.15, volume = 0.12, delay = 0, slideTo = null } = {}) {
  if (!context || muted) return;
  const start = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.05);
}

let stepParity = false;
/** A soft alternating footstep on the garden path. */
export function playStep() {
  stepParity = !stepParity;
  tone(stepParity ? 196 : 175, { type: 'triangle', duration: 0.07, volume: 0.045 });
}

/** A dull thud when walking into a hedge wall. */
export function playBump() {
  tone(92, { type: 'sine', duration: 0.12, volume: 0.1, slideTo: 64 });
}

/** A bright two-note sparkle for a collected gem. */
export function playGem() {
  tone(1318, { duration: 0.14, volume: 0.09 });
  tone(1760, { duration: 0.2, volume: 0.09, delay: 0.07 });
}

/** A small metallic jingle for picking up the brass key. */
export function playKey() {
  tone(988, { type: 'triangle', duration: 0.12, volume: 0.11 });
  tone(1318, { type: 'triangle', duration: 0.12, volume: 0.11, delay: 0.09 });
  tone(1568, { type: 'triangle', duration: 0.26, volume: 0.11, delay: 0.18 });
}

/** The locked gate rattling when reached without the key. */
export function playLocked() {
  tone(220, { type: 'square', duration: 0.09, volume: 0.05 });
  tone(185, { type: 'square', duration: 0.14, volume: 0.05, delay: 0.1 });
}

/** A rising fanfare arpeggio for escaping the maze. */
export function playWin() {
  const notes = [523, 659, 784, 1046, 1318];
  notes.forEach((frequency, index) => {
    tone(frequency, { type: 'triangle', duration: 0.34, volume: 0.12, delay: index * 0.11 });
  });
  tone(1568, { duration: 0.6, volume: 0.1, delay: notes.length * 0.11 });
}
