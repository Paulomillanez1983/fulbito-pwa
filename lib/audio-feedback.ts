type FulbitoAudioCue = "approval" | "admin" | "notice" | "error" | "tap";

const mutedStorageKey = "fulbito:audio-feedback-muted";

let audioUnlocked = false;
let listenersAttached = false;
let lastCueAt = 0;

function AudioContextClass() {
  if (typeof window === "undefined") return null;
  return window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext || null;
}

function primeAudio() {
  audioUnlocked = true;
  const Context = AudioContextClass();
  if (!Context) return;
  try {
    const audio = new Context();
    void audio.resume?.();
    window.setTimeout(() => void audio.close(), 120);
  } catch {
    // Browser audio unlock is best-effort.
  }
}

export function setupFulbitoAudioFeedback() {
  if (typeof window === "undefined" || listenersAttached) return;
  listenersAttached = true;
  window.addEventListener("pointerdown", primeAudio, { once: true, passive: true });
  window.addEventListener("keydown", primeAudio, { once: true });
  window.addEventListener("touchstart", primeAudio, { once: true, passive: true });
}

export function isAudioFeedbackMuted() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(mutedStorageKey) === "1";
  } catch {
    return false;
  }
}

export function setAudioFeedbackMuted(muted: boolean) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(mutedStorageKey, muted ? "1" : "0");
  } catch {
    // Storage may be unavailable in private or restricted contexts.
  }
}

function addTone(audio: AudioContext, destination: AudioNode, startAt: number, duration: number, from: number, to: number, peak: number, type: OscillatorType = "sine") {
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
  gain.connect(destination);

  const oscillator = audio.createOscillator();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, startAt);
  oscillator.frequency.linearRampToValueAtTime(to, startAt + duration * 0.7);
  oscillator.connect(gain);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.02);
}

function playCueGraph(cue: FulbitoAudioCue) {
  const Context = AudioContextClass();
  if (!Context) return false;

  try {
    const audio = new Context();
    void audio.resume?.();
    const now = audio.currentTime + 0.02;
    const master = audio.createGain();
    const compressor = audio.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-24, now);
    compressor.knee.setValueAtTime(16, now);
    compressor.ratio.setValueAtTime(7, now);
    compressor.attack.setValueAtTime(0.004, now);
    compressor.release.setValueAtTime(0.18, now);
    master.gain.setValueAtTime(0.72, now);
    master.connect(compressor);
    compressor.connect(audio.destination);

    if (cue === "approval") {
      addTone(audio, master, now, 0.42, 1120, 1640, 0.12, "sine");
      addTone(audio, master, now + 0.18, 0.5, 1640, 1280, 0.075, "sine");
      addTone(audio, master, now + 0.05, 0.12, 160, 92, 0.035, "triangle");
    } else if (cue === "admin") {
      addTone(audio, master, now, 0.2, 860, 1120, 0.1, "sine");
      addTone(audio, master, now + 0.18, 0.28, 1320, 980, 0.085, "triangle");
    } else if (cue === "notice") {
      addTone(audio, master, now, 0.18, 740, 920, 0.06, "triangle");
      addTone(audio, master, now + 0.16, 0.22, 920, 1160, 0.055, "sine");
    } else if (cue === "error") {
      addTone(audio, master, now, 0.28, 220, 180, 0.075, "sawtooth");
      addTone(audio, master, now + 0.18, 0.22, 180, 150, 0.055, "triangle");
    } else {
      addTone(audio, master, now, 0.08, 680, 860, 0.04, "triangle");
    }

    const closeDelay = cue === "approval" ? 1050 : cue === "admin" ? 760 : 520;
    window.setTimeout(() => void audio.close(), closeDelay);
    return true;
  } catch {
    return false;
  }
}

export function playFulbitoCue(cue: FulbitoAudioCue, options: { force?: boolean } = {}) {
  if (typeof window === "undefined") return false;
  if (isAudioFeedbackMuted()) return false;
  if (!options.force && !audioUnlocked) return false;
  const now = Date.now();
  if (!options.force && now - lastCueAt < 380) return false;
  lastCueAt = now;
  return playCueGraph(cue);
}
