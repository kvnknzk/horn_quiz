/**
 * Lightweight Web Audio API French horn note synthesizer (zero dependencies).
 */

const MUTE_STORAGE_KEY = 'horn_quiz_muted';

let audioCtx = null;
let masterGain = null;
let activeVoiceStop = null;
let muted = readStoredMute();

function readStoredMute() {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeStoredMute(value) {
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, String(value));
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function ensureAudioContext() {
  if (audioCtx) return audioCtx;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;

  audioCtx = new AudioCtx();
  masterGain = audioCtx.createGain();
  masterGain.gain.value = 0.34;
  masterGain.connect(audioCtx.destination);
  return audioCtx;
}

export function midiToFrequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function isMuted() {
  return muted;
}

export function setMuted(nextMuted) {
  muted = Boolean(nextMuted);
  writeStoredMute(muted);
  if (muted && activeVoiceStop) {
    activeVoiceStop();
  }
  return muted;
}

export function toggleMuted() {
  const next = !muted;
  setMuted(next);
  if (!next) {
    unlockAudio();
  }
  return next;
}

/**
 * Unlock / resume AudioContext directly inside a user gesture handler
 * to comply with mobile browser autoplay restrictions.
 */
export function unlockAudio() {
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Play a warm, brass-like synthesized French horn tone at the given MIDI pitch.
 * Returns duration in milliseconds if played, or 0 if muted/unavailable.
 */
export function playConcertNote(midi, { durationSec = 0.85, force = false } = {}) {
  if (muted && !force) return 0;

  const ctx = ensureAudioContext();
  if (!ctx) return 0;

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  if (activeVoiceStop) {
    activeVoiceStop();
  }

  const now = ctx.currentTime;
  const freq = midiToFrequency(midi);

  // Warm brass voice: sawtooth for harmonics + triangle for round fundamental body
  const oscSaw = ctx.createOscillator();
  oscSaw.type = 'sawtooth';
  oscSaw.frequency.setValueAtTime(freq, now);

  const oscTri = ctx.createOscillator();
  oscTri.type = 'triangle';
  oscTri.frequency.setValueAtTime(freq, now);

  const sawGain = ctx.createGain();
  sawGain.gain.setValueAtTime(0.42, now);

  const triGain = ctx.createGain();
  triGain.gain.setValueAtTime(0.58, now);

  // Brass low-pass filter with subtle attack bloom
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.setValueAtTime(1.4, now);

  const startCutoff = Math.min(2600, Math.max(420, freq * 1.9));
  const peakCutoff = Math.min(4200, Math.max(850, freq * 4.2));
  const sustainCutoff = Math.min(3200, Math.max(620, freq * 2.7));

  filter.frequency.setValueAtTime(startCutoff, now);
  filter.frequency.exponentialRampToValueAtTime(peakCutoff, now + 0.065);
  filter.frequency.exponentialRampToValueAtTime(sustainCutoff, now + 0.24);

  // Smooth ADSR envelope
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(0.95, now + 0.048);
  env.gain.exponentialRampToValueAtTime(0.72, now + 0.2);
  env.gain.setValueAtTime(0.72, now + Math.max(0.22, durationSec - 0.24));
  env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  oscSaw.connect(sawGain);
  oscTri.connect(triGain);
  sawGain.connect(filter);
  triGain.connect(filter);
  filter.connect(env);
  env.connect(masterGain);

  oscSaw.start(now);
  oscTri.start(now);

  const stopTime = now + durationSec + 0.03;
  oscSaw.stop(stopTime);
  oscTri.stop(stopTime);

  let stopped = false;
  const stopNow = () => {
    if (stopped) return;
    stopped = true;
    activeVoiceStop = null;
    try {
      const t = ctx.currentTime;
      env.gain.cancelScheduledValues(t);
      env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      oscSaw.stop(t + 0.045);
      oscTri.stop(t + 0.045);
    } catch {
      // Ignore already-stopped nodes
    }
  };

  activeVoiceStop = stopNow;

  oscSaw.onended = () => {
    if (activeVoiceStop === stopNow) {
      activeVoiceStop = null;
    }
    oscSaw.disconnect();
    oscTri.disconnect();
    sawGain.disconnect();
    triGain.disconnect();
    filter.disconnect();
    env.disconnect();
  };

  return Math.round(durationSec * 1000);
}
