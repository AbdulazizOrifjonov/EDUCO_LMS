/**
 * Real Christmas Bell & Sleigh Bell Sound Engine
 * Uses authentic downloaded Mixkit holiday bell MP3 recordings pre-decoded
 * into Web Audio API AudioBuffers (with automatic leading-silence trimming and
 * HTMLAudioElement + Web Audio fallback) so every ornament hover or click jingles
 * instantaneously and crisply.
 */

const SOUND_URLS = {
  bell: '/sounds/sleigh-bells.mp3',
  glass: '/sounds/happy-bells.mp3',
  star: '/sounds/christmas-magic.mp3',
  icicle: '/sounds/magic-glitter.mp3',
  reveal: '/sounds/christmas-reveal.mp3',
};

let sharedCtx = null;
let listenersBound = false;
let preloadStarted = false;
let lastGlobalPlayMs = 0;
let muted = false;

const rawArrayBuffers = new Map();
const decodedBuffers = new Map();
const lockSubscribers = new Set();

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedCtx) {
    try {
      sharedCtx = new AudioCtx();
      sharedCtx.onstatechange = notifySubscribers;
    } catch {
      return null;
    }
  }
  return sharedCtx;
}

export function isFestiveAudioUnlocked() {
  if (typeof window === 'undefined') return true;
  const ctx = getAudioContext();
  if (!ctx) return true;
  return ctx.state === 'running';
}

export function isFestiveAudioMuted() {
  return muted;
}

export function setFestiveAudioMuted(nextMuted) {
  muted = Boolean(nextMuted);
  notifySubscribers();
}

function notifySubscribers() {
  const unlocked = isFestiveAudioUnlocked();
  lockSubscribers.forEach((cb) => {
    try {
      cb({ unlocked, muted });
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function subscribeFestiveAudioState(cb) {
  lockSubscribers.add(cb);
  cb({ unlocked: isFestiveAudioUnlocked(), muted });
  return () => lockSubscribers.delete(cb);
}

/**
 * Finds the first audible sample offset in seconds so MP3 preview padding
 * never delays hover response.
 */
function findAudioStartOffset(audioBuffer) {
  try {
    const data = audioBuffer.getChannelData(0);
    const len = data.length;
    const sr = audioBuffer.sampleRate || 44100;
    // Scan up to first 1.5s for first non-silent sample above -36dB
    const maxScan = Math.min(len, Math.floor(sr * 1.5));
    for (let i = 0; i < maxScan; i += 1) {
      if (Math.abs(data[i]) > 0.014) {
        return Math.max(0, i / sr - 0.004);
      }
    }
  } catch {
    // Fallback to 0 offset
  }
  return 0;
}

async function fetchRawSounds() {
  if (
    preloadStarted ||
    typeof window === 'undefined' ||
    typeof window.fetch !== 'function' ||
    !/^https?:$/i.test(window.location?.protocol || '')
  ) {
    return;
  }
  preloadStarted = true;

  await Promise.all(
    Object.entries(SOUND_URLS).map(async ([key, url]) => {
      try {
        const res = await window.fetch(url);
        if (!res.ok) return;
        const ab = await res.arrayBuffer();
        rawArrayBuffers.set(key, ab);
        await decodeSoundKey(key);
      } catch {
        // Ignore fetch errors cleanly in test or offline environments
      }
    })
  );
}

async function decodeSoundKey(key) {
  if (decodedBuffers.has(key)) return decodedBuffers.get(key);
  const ctx = getAudioContext();
  const ab = rawArrayBuffers.get(key);
  if (!ctx || !ab) return null;

  try {
    // Copy buffer because decodeAudioData detaches the passed ArrayBuffer
    const copy = ab.slice(0);
    const decoded = await ctx.decodeAudioData(copy);
    const offset = findAudioStartOffset(decoded);
    const entry = { buffer: decoded, offset };
    decodedBuffers.set(key, entry);
    return entry;
  } catch {
    return null;
  }
}

async function decodeAllPending() {
  await Promise.all(Object.keys(SOUND_URLS).map((k) => decodeSoundKey(k)));
}

export async function unlockFestiveAudio() {
  const ctx = getAudioContext();
  if (!ctx) return false;

  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // Autoplay blocked until real click/keydown
    }
  }

  await decodeAllPending();
  notifySubscribers();
  return ctx.state === 'running';
}

export function ensureFestiveAudioUnlocked() {
  if (typeof window === 'undefined') return;
  fetchRawSounds();

  if (listenersBound) return;
  listenersBound = true;

  const unlockOnGesture = () => {
    unlockFestiveAudio();
  };

  window.addEventListener('pointerdown', unlockOnGesture, { capture: true, passive: true });
  window.addEventListener('mousedown', unlockOnGesture, { capture: true, passive: true });
  window.addEventListener('keydown', unlockOnGesture, { capture: true, passive: true });
  window.addEventListener('touchstart', unlockOnGesture, { capture: true, passive: true });
}

function playSynthFallback(ctx, kind = 'bell', index = 0) {
  const notes = [659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
  const baseFreq = notes[Math.abs(index) % notes.length];
  const t = ctx.currentTime + 0.005;

  const partials = kind === 'bell' ? [1, 2.0, 2.756, 4.02] : [1, 2.0, 3.01];
  partials.forEach((mult, idx) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = idx === 0 && kind === 'bell' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(baseFreq * mult, t);
    const amp = 0.24 / (idx + 1);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.9);
  });
}

function playHtmlAudioFallback(url) {
  try {
    if (typeof window === 'undefined' || typeof window.Audio !== 'function') return;
    const el = new window.Audio(url);
    el.volume = 0.72;
    const p = el.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {});
    }
  } catch {
    // Ignore playback errors
  }
}

/**
 * Plays a genuine preloaded Mixkit Christmas bell / sleigh-bell clip when hovering
 * or clicking an ornament.
 * @param {'glass' | 'bell' | 'star' | 'icicle'} kind
 * @param {number} index - Ornament index for subtle natural pitch variation
 * @param {boolean} isExplicitClick - True when triggered by direct click/tap
 */
export async function playOrnamentSound(kind = 'bell', index = 0, isExplicitClick = false) {
  if (muted) return false;

  try {
    ensureFestiveAudioUnlocked();

    const nowMs = Date.now();
    if (!isExplicitClick && nowMs - lastGlobalPlayMs < 130) return true;
    lastGlobalPlayMs = nowMs;

    const soundKey = SOUND_URLS[kind] ? kind : 'bell';
    const ctx = getAudioContext();

    if (ctx) {
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {
          // Blocked until click
        }
        notifySubscribers();
      }

      if (ctx.state === 'running') {
        const entry = decodedBuffers.get(soundKey) || (await decodeSoundKey(soundKey));
        if (entry?.buffer) {
          const source = ctx.createBufferSource();
          const gainNode = ctx.createGain();
          source.buffer = entry.buffer;

          // Subtle organic pitch variation across ornaments so sweeping sounds musical
          const semitoneShifts = [1.0, 1.06, 0.94, 1.12];
          source.playbackRate.value = semitoneShifts[Math.abs(index) % semitoneShifts.length];

          const clipDuration = Math.min(1.65, Math.max(0.4, entry.buffer.duration - entry.offset));
          const now = ctx.currentTime;
          gainNode.gain.setValueAtTime(0.01, now);
          gainNode.gain.linearRampToValueAtTime(0.85, now + 0.015);
          gainNode.gain.setValueAtTime(0.85, now + Math.max(0.05, clipDuration - 0.35));
          gainNode.gain.exponentialRampToValueAtTime(0.001, now + clipDuration);

          source.connect(gainNode);
          gainNode.connect(ctx.destination);
          source.start(now, entry.offset, clipDuration + 0.02);
          return true;
        }

        // Fallback if still fetching/decoding MP3 bytes
        playHtmlAudioFallback(SOUND_URLS[soundKey]);
        playSynthFallback(ctx, kind, index);
        return true;
      }
    }

    // If AudioContext suspended on pure hover before click, still attempt HTMLAudio on click
    if (isExplicitClick) {
      playHtmlAudioFallback(SOUND_URLS[soundKey]);
    }
    notifySubscribers();
    return false;
  } catch {
    return false;
  }
}
