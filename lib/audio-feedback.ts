export type FulbitoAudioCue = "approval" | "admin" | "notice" | "error" | "tap" | "gol";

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
    } else if (cue === "gol") {
      /**
       * EL GOL DE FULBITO.
       *
       * Se disena, no se copia: son osciladores, sin archivo de por medio. Y el diseno sigue
       * lo que la evidencia de sonido de marca sostiene (sonidos cortos, con carga positiva
       * y asociacion inmediata al momento) y lo que la practica de diseno de alertas marca
       * como lo que la gente TERMINA SILENCIANDO:
       *
       *   - LARGO: cansa, se apaga. Este dura 0,7 segundos en total.
       *   - DESCENDENTE o disonante: el oido lo lee como error o peligro. Este SUBE y termina
       *     arriba, en la nota mas alta.
       *   - CHIRRIANTE (sierra, cuadrada): molesta. Este usa seno y triangulo.
       *   - PARECIDO a los otros avisos de la app: no se distingue. Este es el unico con
       *     golpe de pie y dos notas de celebracion.
       *   - SIN CONTROL: la persona tiene que poder apagarlo. Sigue respetando el boton de
       *     sonido de siempre (`isAudioFeedbackMuted`).
       *
       * Y una verdad incomoda que corresponde decir: esto suena con la APP ABIERTA. Con la
       * app cerrada, el sonido lo elige Android (el canal de notificacion), y ningun sitio
       * web puede cambiarlo. El gol de la notificacion no es nuestro para elegir.
       */
      // 1) El pie contra la pelota: un golpe seco abajo.
      addTone(audio, master, now, 0.1, 150, 72, 0.08, "triangle");
      // 2) La red: sube y se abre.
      addTone(audio, master, now + 0.04, 0.3, 520, 880, 0.055, "sine");
      // 3) Las dos notas de la hinchada. La ultima es la mas alta: cierra arriba.
      addTone(audio, master, now + 0.15, 0.26, 880, 1180, 0.085, "sine");
      addTone(audio, master, now + 0.33, 0.32, 1320, 1760, 0.07, "sine");
    } else if (cue === "error") {
      addTone(audio, master, now, 0.28, 220, 180, 0.075, "sawtooth");
      addTone(audio, master, now + 0.18, 0.22, 180, 150, 0.055, "triangle");
    } else {
      addTone(audio, master, now, 0.08, 680, 860, 0.04, "triangle");
    }

    const closeDelay = cue === "approval" ? 1050 : cue === "gol" ? 980 : cue === "admin" ? 760 : 520;
    window.setTimeout(() => void audio.close(), closeDelay);
    return true;
  } catch {
    return false;
  }
}

/**
 * Que suena cuando llega un aviso.
 *
 * Un resultado de partido no puede sonar igual que "te aprobamos la cuenta": el gol es el
 * momento que la persona espera, y suena como tal.
 */
export function audioCueForNotification(notification: { notification_type?: string | null; priority?: string | null }): FulbitoAudioCue {
  const tipo = String(notification?.notification_type || "").toLowerCase();
  if (/result|goal|gol|match|partido|tournament|torneo|league|liga/.test(tipo)) return "gol";
  return notification?.priority === "high" ? "approval" : "notice";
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
