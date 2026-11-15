/**
 * French horn audio engine using Web Audio API:
 * - Tuned to A4 = 442 Hz
 * - Plays real sampled French horn recordings (VSCO-2 CE, CC0 1.0)
 * - Falls back to a warm brass synth if offline or while decoding fails
 */

const MUTE_STORAGE_KEY = 'horn_quiz_muted';
const VOICE_STORAGE_KEY = 'horn_quiz_voice';
const DEFAULT_VOICE_ID = 'horn';
export const CONCERT_A4_HZ = 442;
export const DEFAULT_NOTE_DURATION_SEC = 1.5;

/**
 * VSCO-2 CE F Horn sustain samples (normalized & trimmed to 2.5s mono MP3).
 * `rootFreq` is each sample's measured steady-state fundamental frequency (Hz)
 * so `playbackRate = targetFreq442 / rootFreq` tunes every note accurately to A=442 Hz.
 */
const HORN_SAMPLES = [
  { id: 'A1', midi: 33, rootFreq: 54.77, url: './assets/audio/horn/A1.mp3' },
  { id: 'C2', midi: 36, rootFreq: 65.28, url: './assets/audio/horn/C2.mp3' },
  { id: 'Ds2', midi: 39, rootFreq: 77.56, url: './assets/audio/horn/Ds2.mp3' },
  { id: 'G2', midi: 43, rootFreq: 98.17, url: './assets/audio/horn/G2.mp3' },
  { id: 'As2', midi: 46, rootFreq: 116.63, url: './assets/audio/horn/As2.mp3' },
  { id: 'D3', midi: 50, rootFreq: 146.48, url: './assets/audio/horn/D3.mp3' },
  { id: 'F3', midi: 53, rootFreq: 174.53, url: './assets/audio/horn/F3.mp3' },
  { id: 'A3', midi: 57, rootFreq: 219.98, url: './assets/audio/horn/A3.mp3' },
  { id: 'C4', midi: 60, rootFreq: 260.97, url: './assets/audio/horn/C4.mp3' },
  { id: 'D5', midi: 74, rootFreq: 589.29, url: './assets/audio/horn/D5.mp3' },
  { id: 'F5', midi: 77, rootFreq: 698.78, url: './assets/audio/horn/F5.mp3' },
];

/**
 * Extensible registry of playback voices.
 * Add additional sampled instruments (`type: 'sample', samples: [...]`)
 * or synthesized voices (`type: 'synth'`) here.
 */
export const AUDIO_VOICES = {
  horn: {
    id: 'horn',
    label: 'Horn',
    fullName: 'French Horn',
    type: 'sample',
    samples: HORN_SAMPLES,
  },
  synth: {
    id: 'synth',
    label: 'Synth',
    fullName: 'Brass Synth',
    type: 'synth',
  },
  'horn+voice': {
    id: 'horn+voice',
    label: 'Horn+Voice',
    fullName: 'French Horn + German Voice',
    type: 'sample',
    samples: HORN_SAMPLES,
    withVoice: true,
  },
};

let audioCtx = null;
let masterGain = null;
let activeVoiceStop = null;
let activePlayToken = 0;
let muted = readStoredMute();
let currentVoiceId = readStoredVoice();

const sampleBuffers = new Map();
const pendingSampleLoads = new Map();
const voiceBuffers = new Map();
const pendingVoiceLoads = new Map();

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

function readStoredVoice() {
  try {
    const stored = window.localStorage.getItem(VOICE_STORAGE_KEY);
    if (stored && stored in AUDIO_VOICES) {
      return stored;
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return DEFAULT_VOICE_ID;
}

function writeStoredVoice(value) {
  try {
    window.localStorage.setItem(VOICE_STORAGE_KEY, value);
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
  masterGain.gain.value = 0.85;
  masterGain.connect(audioCtx.destination);
  return audioCtx;
}

export function midiToFrequency(midi, referenceA4 = CONCERT_A4_HZ) {
  return referenceA4 * Math.pow(2, (midi - 69) / 12);
}

function findNearestSample(midi, samples) {
  let best = samples[0];
  let bestDist = Math.abs(midi - best.midi);

  for (let i = 1; i < samples.length; i += 1) {
    const candidate = samples[i];
    const dist = Math.abs(midi - candidate.midi);
    // Strict `<` keeps ties (e.g. G4 between C4 and D5) on the lower sample,
    // which pitches upward naturally without darkening the attack.
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }

  return best;
}

function getSampleCacheKey(voiceId, sampleId) {
  return `${voiceId}:${sampleId}`;
}

function loadSampleBuffer(ctx, voiceId, sample) {
  const cacheKey = getSampleCacheKey(voiceId, sample.id);
  const cached = sampleBuffers.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const inFlight = pendingSampleLoads.get(cacheKey);
  if (inFlight) return inFlight;

  const promise = fetch(sample.url)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then((arrayBuf) => ctx.decodeAudioData(arrayBuf))
    .then((audioBuf) => {
      sampleBuffers.set(cacheKey, audioBuf);
      pendingSampleLoads.delete(cacheKey);
      return audioBuf;
    })
    .catch(() => {
      pendingSampleLoads.delete(cacheKey);
      return null;
    });

  pendingSampleLoads.set(cacheKey, promise);
  return promise;
}

export function preloadVoiceSamples(voiceId = currentVoiceId) {
  const voice = AUDIO_VOICES[voiceId];
  if (!voice || voice.type !== 'sample' || !voice.samples?.length) return;

  const ctx = ensureAudioContext();
  if (!ctx) return;

  for (const sample of voice.samples) {
    const cacheKey = getSampleCacheKey(voice.id, sample.id);
    if (!sampleBuffers.has(cacheKey) && !pendingSampleLoads.has(cacheKey)) {
      loadSampleBuffer(ctx, voice.id, sample);
    }
  }
}

export function preloadHornSamples() {
  preloadVoiceSamples('horn');
}

function loadVoiceBuffer(ctx, germanNameWithOctave) {
  if (!germanNameWithOctave) return Promise.resolve(null);
  const cached = voiceBuffers.get(germanNameWithOctave);
  if (cached) return Promise.resolve(cached);

  const inFlight = pendingVoiceLoads.get(germanNameWithOctave);
  if (inFlight) return inFlight;

  const url = `./assets/audio/voice/${encodeURIComponent(germanNameWithOctave)}.mp3`;
  const promise = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then((arrayBuf) => ctx.decodeAudioData(arrayBuf))
    .then((audioBuf) => {
      voiceBuffers.set(germanNameWithOctave, audioBuf);
      pendingVoiceLoads.delete(germanNameWithOctave);
      return audioBuf;
    })
    .catch(() => {
      pendingVoiceLoads.delete(germanNameWithOctave);
      return null;
    });

  pendingVoiceLoads.set(germanNameWithOctave, promise);
  return promise;
}

export function preloadVoiceClip(germanNameWithOctave) {
  const voice = AUDIO_VOICES[currentVoiceId];
  if (!germanNameWithOctave || !voice?.withVoice) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;
  loadVoiceBuffer(ctx, germanNameWithOctave);
}

export function getVoice() {
  return currentVoiceId;
}

export function setVoice(nextVoiceId) {
  if (!(nextVoiceId in AUDIO_VOICES)) {
    return currentVoiceId;
  }
  if (nextVoiceId !== currentVoiceId && activeVoiceStop) {
    activeVoiceStop();
  }
  currentVoiceId = nextVoiceId;
  writeStoredVoice(currentVoiceId);
  if (audioCtx) {
    preloadVoiceSamples(currentVoiceId);
  }
  return currentVoiceId;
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
 * to comply with mobile browser autoplay restrictions, and begin preloading samples.
 */
export function unlockAudio() {
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    preloadVoiceSamples(currentVoiceId);
    return true;
  } catch {
    return false;
  }
}

function startSampleVoice(ctx, buffer, playbackRate, durationSec, isCancelled) {
  if (isCancelled()) return;

  const now = ctx.currentTime;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.setValueAtTime(playbackRate, now);

  // Respect actual scaled buffer length in case playbackRate speeds it up
  const availableDur = buffer.duration / playbackRate;
  const effectiveDur = Math.min(durationSec, Math.max(0.25, availableDur - 0.02));
  const fadeStart = Math.max(0.08, effectiveDur - 0.22);

  const env = ctx.createGain();
  env.gain.setValueAtTime(1.0, now);
  env.gain.setValueAtTime(1.0, now + fadeStart);
  env.gain.exponentialRampToValueAtTime(0.0001, now + effectiveDur);

  source.connect(env);
  env.connect(masterGain);

  source.start(now);
  source.stop(now + effectiveDur + 0.03);

  let stopped = false;
  const stopNow = () => {
    if (stopped) return;
    stopped = true;
    if (activeVoiceStop === stopNow) {
      activeVoiceStop = null;
    }
    try {
      const t = ctx.currentTime;
      env.gain.cancelScheduledValues(t);
      env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      source.stop(t + 0.045);
    } catch {
      // Ignore already-stopped nodes
    }
  };

  activeVoiceStop = stopNow;

  source.onended = () => {
    if (activeVoiceStop === stopNow) {
      activeVoiceStop = null;
    }
    source.disconnect();
    env.disconnect();
  };
}

function startSynthFallbackVoice(ctx, midi, durationSec, isCancelled) {
  if (isCancelled()) return;

  const now = ctx.currentTime;
  const freq = midiToFrequency(midi);

  // Dual slightly-detuned sawtooth oscillators for richer brass harmonics
  const oscA = ctx.createOscillator();
  oscA.type = 'sawtooth';
  oscA.frequency.setValueAtTime(freq, now);
  oscA.detune.setValueAtTime(-3.5, now);

  const oscB = ctx.createOscillator();
  oscB.type = 'sawtooth';
  oscB.frequency.setValueAtTime(freq, now);
  oscB.detune.setValueAtTime(3.5, now);

  const mixGain = ctx.createGain();
  mixGain.gain.setValueAtTime(0.22, now);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.setValueAtTime(1.6, now);

  const startCutoff = Math.min(2800, Math.max(520, freq * 2.4));
  const peakCutoff = Math.min(4800, Math.max(1100, freq * 5.2));
  const sustainCutoff = Math.min(3400, Math.max(760, freq * 3.4));

  filter.frequency.setValueAtTime(startCutoff, now);
  filter.frequency.exponentialRampToValueAtTime(peakCutoff, now + 0.075);
  filter.frequency.exponentialRampToValueAtTime(sustainCutoff, now + 0.28);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(0.95, now + 0.055);
  env.gain.exponentialRampToValueAtTime(0.74, now + 0.24);
  env.gain.setValueAtTime(0.74, now + Math.max(0.28, durationSec - 0.28));
  env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  oscA.connect(mixGain);
  oscB.connect(mixGain);
  mixGain.connect(filter);
  filter.connect(env);
  env.connect(masterGain);

  oscA.start(now);
  oscB.start(now);

  const stopTime = now + durationSec + 0.03;
  oscA.stop(stopTime);
  oscB.stop(stopTime);

  let stopped = false;
  const stopNow = () => {
    if (stopped) return;
    stopped = true;
    if (activeVoiceStop === stopNow) {
      activeVoiceStop = null;
    }
    try {
      const t = ctx.currentTime;
      env.gain.cancelScheduledValues(t);
      env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      oscA.stop(t + 0.045);
      oscB.stop(t + 0.045);
    } catch {
      // Ignore already-stopped nodes
    }
  };

  activeVoiceStop = stopNow;

  oscA.onended = () => {
    if (activeVoiceStop === stopNow) {
      activeVoiceStop = null;
    }
    oscA.disconnect();
    oscB.disconnect();
    mixGain.disconnect();
    filter.disconnect();
    env.disconnect();
  };
}

/**
 * Play a tone at the given MIDI pitch tuned to A4 = 442 Hz using the selected voice.
 * Sampled voices fall back to the brass synth if offline or decoding fails.
 * Returns duration in milliseconds if played, or 0 if muted/unavailable.
 */
export function playConcertNote(
  midi,
  {
    durationSec = DEFAULT_NOTE_DURATION_SEC,
    force = false,
    germanNameWithOctave = null,
    playVoice = false,
  } = {}
) {
  if (muted && !force) return 0;

  const ctx = ensureAudioContext();
  if (!ctx) return 0;

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  if (activeVoiceStop) {
    activeVoiceStop();
  }

  activePlayToken += 1;
  const token = activePlayToken;
  let cancelled = false;
  let voiceTimer = null;

  const cancelPending = () => {
    cancelled = true;
    if (voiceTimer !== null) {
      window.clearTimeout(voiceTimer);
      voiceTimer = null;
    }
    if (activeVoiceStop === cancelPending) {
      activeVoiceStop = null;
    }
  };
  activeVoiceStop = cancelPending;

  const isCancelled = () => cancelled || token !== activePlayToken || (muted && !force);

  const voice = AUDIO_VOICES[currentVoiceId] ?? AUDIO_VOICES[DEFAULT_VOICE_ID];
  const shouldPlayVoice =
    Boolean(voice.withVoice) && playVoice && Boolean(germanNameWithOctave);
  const toneDurationSec = shouldPlayVoice ? Math.min(durationSec, 0.78) : durationSec;

  if (voice.type !== 'sample' || !voice.samples?.length) {
    startSynthFallbackVoice(ctx, midi, toneDurationSec, isCancelled);
    return Math.round(toneDurationSec * 1000);
  }

  const sample = findNearestSample(midi, voice.samples);
  const targetFreq = midiToFrequency(midi);
  const playbackRate = targetFreq / sample.rootFreq;
  const cacheKey = getSampleCacheKey(voice.id, sample.id);

  const cachedBuffer = sampleBuffers.get(cacheKey);
  if (cachedBuffer) {
    startSampleVoice(ctx, cachedBuffer, playbackRate, toneDurationSec, isCancelled);
  } else {
    loadSampleBuffer(ctx, voice.id, sample).then((buffer) => {
      if (isCancelled()) return;
      if (buffer) {
        startSampleVoice(ctx, buffer, playbackRate, toneDurationSec, isCancelled);
      } else {
        startSynthFallbackVoice(ctx, midi, toneDurationSec, isCancelled);
      }
    });
    preloadVoiceSamples(voice.id);
  }

  if (shouldPlayVoice) {
    const voicePromise = loadVoiceBuffer(ctx, germanNameWithOctave);
    const hornDelayMs = Math.round(toneDurationSec * 1000);
    voiceTimer = window.setTimeout(() => {
      voiceTimer = null;
      if (isCancelled()) return;
      voicePromise.then((voiceBuffer) => {
        if (isCancelled() || !voiceBuffer) return;
        startSampleVoice(ctx, voiceBuffer, 1.0, 1.35, isCancelled);
      });
    }, hornDelayMs);
    return hornDelayMs + 1200;
  }

  return Math.round(toneDurationSec * 1000);
}
