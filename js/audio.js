import { DIRECTION_ARROWS, VALID_DIRECTIONS } from "./constants.js";

const STORAGE_KEY = "drumMaze.settings.v1";

export const DEFAULT_AUDIO_SETTINGS = Object.freeze({
  masterEnabled: true,
  cueVolume: 0.8,
  sfxVolume: 0.75,
});

export const DIRECTION_CUES = Object.freeze({
  up: { direction: "up", arrow: DIRECTION_ARROWS.up, label: "UP • 1 Low Bass" },
  down: { direction: "down", arrow: DIRECTION_ARROWS.down, label: "DOWN • 1 Sharp Snare" },
  left: { direction: "left", arrow: DIRECTION_ARROWS.left, label: "LEFT • 2 Quick Low" },
  right: { direction: "right", arrow: DIRECTION_ARROWS.right, label: "RIGHT • 2 Quick Sharp" },
});

/**
 * Web Audio API engine for synthesizing directional drum cues and sound effects,
 * with separate cue/SFX gain buses, autoplay unlock, and localStorage persistence.
 */
export class AudioEngine {
  constructor() {
    this.context = null;
    this.masterGain = null;
    this.cueGain = null;
    this.sfxGain = null;

    const saved = this.#loadSettings();
    this.masterEnabled = saved.masterEnabled;
    this.cueVolume = saved.cueVolume;
    this.sfxVolume = saved.sfxVolume;
  }

  /**
   * Lazily create and resume the AudioContext after a user gesture.
   * @returns {AudioContext | null}
   */
  ensureContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      return null;
    }

    if (!this.context) {
      this.context = new AudioCtx();
      this.masterGain = this.context.createGain();
      this.cueGain = this.context.createGain();
      this.sfxGain = this.context.createGain();

      this.cueGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.context.destination);

      this.#applyGains();
    }

    if (this.context.state === "suspended") {
      this.context.resume().catch(() => {});
    }

    return this.context;
  }

  /**
   * Attach one-time global interaction listeners to unlock Web Audio early.
   */
  bindUnlockOnInteraction() {
    const unlock = () => {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === "running") {
        window.removeEventListener("pointerdown", unlock);
        window.removeEventListener("keydown", unlock);
      }
    };
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock, { passive: true });
  }

  /**
   * Enable or disable master audio output and persist preference.
   * @param {boolean} enabled
   */
  setMasterEnabled(enabled) {
    this.masterEnabled = Boolean(enabled);
    this.#applyGains();
    this.#saveSettings();
  }

  /** @returns {boolean} */
  isMasterEnabled() {
    return this.masterEnabled;
  }

  /**
   * Set normalized drum cue volume in [0, 1] and persist preference.
   * @param {number} value
   */
  setCueVolume(value) {
    this.cueVolume = this.#clamp01(value);
    this.#applyGains();
    this.#saveSettings();
  }

  /** @returns {number} */
  getCueVolume() {
    return this.cueVolume;
  }

  /**
   * Set normalized sound effects volume in [0, 1] and persist preference.
   * @param {number} value
   */
  setSfxVolume(value) {
    this.sfxVolume = this.#clamp01(value);
    this.#applyGains();
    this.#saveSettings();
  }

  /** @returns {number} */
  getSfxVolume() {
    return this.sfxVolume;
  }

  /**
   * Reset all audio settings to defaults and persist.
   */
  resetSettings() {
    this.masterEnabled = DEFAULT_AUDIO_SETTINGS.masterEnabled;
    this.cueVolume = DEFAULT_AUDIO_SETTINGS.cueVolume;
    this.sfxVolume = DEFAULT_AUDIO_SETTINGS.sfxVolume;
    this.#applyGains();
    this.#saveSettings();
    return this.getSettings();
  }

  /**
   * Return current settings snapshot.
   */
  getSettings() {
    return {
      masterEnabled: this.masterEnabled,
      cueVolume: this.cueVolume,
      sfxVolume: this.sfxVolume,
    };
  }

  /**
   * UP cue: One low-pitched bass drum hit.
   */
  playUpCue() {
    this.#withReadyCueContext((ctx, now) => {
      this.#scheduleLowDrumHit(ctx, now, 132, 40, 0.2, 0.95);
    });
  }

  /**
   * DOWN cue: One sharp snare hit.
   */
  playDownCue() {
    this.#withReadyCueContext((ctx, now) => {
      this.#scheduleSnareHit(ctx, now);
    });
  }

  /**
   * LEFT cue: Two quick low-pitched drum hits.
   */
  playLeftCue() {
    this.#withReadyCueContext((ctx, now) => {
      this.#scheduleLowDrumHit(ctx, now, 175, 62, 0.11, 0.85);
      this.#scheduleLowDrumHit(ctx, now + 0.13, 175, 62, 0.12, 0.9);
    });
  }

  /**
   * RIGHT cue: Two quick sharp percussion hits.
   */
  playRightCue() {
    this.#withReadyCueContext((ctx, now) => {
      this.#scheduleSharpPercHit(ctx, now);
      this.#scheduleSharpPercHit(ctx, now + 0.12);
    });
  }

  /**
   * Play a selected directional cue and emit visual cue notification.
   * @param {"up" | "down" | "left" | "right"} direction
   * @returns {{direction: string, arrow: string, label: string} | null}
   */
  playDirectionCue(direction) {
    const meta = DIRECTION_CUES[direction];
    if (!meta) return null;

    switch (direction) {
      case "up":
        this.playUpCue();
        break;
      case "down":
        this.playDownCue();
        break;
      case "left":
        this.playLeftCue();
        break;
      case "right":
        this.playRightCue();
        break;
      default:
        return null;
    }

    return { ...meta };
  }

  /**
   * Select and play a random directional cue from allowed directions.
   * @param {Array<"up" | "down" | "left" | "right">} [allowedDirections]
   * @returns {{direction: string, arrow: string, label: string} | null}
   */
  playRandomDirectionCue(allowedDirections = VALID_DIRECTIONS) {
    const pool = Array.isArray(allowedDirections)
      ? allowedDirections.filter((dir) => Boolean(DIRECTION_CUES[dir]))
      : [];
    const candidates = pool.length > 0 ? pool : VALID_DIRECTIONS;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    return this.playDirectionCue(chosen);
  }

  /**
   * Synthesize a crisp hi-hat / UI sound effect tick (routed to SFX bus).
   */
  playHiHat() {
    this.#withReadySfxContext((ctx, now) => {
      const bufferSize = Math.floor(ctx.sampleRate * 0.06);
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);

      for (let i = 0; i < bufferSize; i += 1) {
        output[i] = Math.random() * 2 - 1;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.setValueAtTime(5200, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.32, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.sfxGain);
      noise.start(now);

      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);

      oscGain.gain.setValueAtTime(0.2, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

      osc.connect(oscGain);
      oscGain.connect(this.sfxGain);

      osc.start(now);
      osc.stop(now + 0.055);
    });
  }

  /**
   * Synthesize a subtle UI confirmation chime (routed to SFX bus).
   */
  playSfxChime() {
    this.#withReadySfxContext((ctx, now) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.09);

      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

      osc.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(now);
      osc.stop(now + 0.12);
    });
  }

  /**
   * Synthesize a short muted buzz for incorrect cue responses (routed to SFX bus).
   */
  playMismatch() {
    this.#withReadySfxContext((ctx, now) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.12);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

      osc.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(now);
      osc.stop(now + 0.14);
    });
  }

  /**
   * Synthesize an ascending celebratory chime for level completion (SFX bus).
   */
  playWin() {
    this.#withReadySfxContext((ctx, now) => {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const start = now + idx * 0.08;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.26, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(start);
        osc.stop(start + 0.2);
      });
    });
  }

  /**
   * Synthesize a sharp 2-note hit when losing a life (SFX bus).
   */
  playLifeLost() {
    this.#withReadySfxContext((ctx, now) => {
      [290, 145].forEach((freq, idx) => {
        const start = now + idx * 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.65, start + 0.11);
        gain.gain.setValueAtTime(0.28, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(start);
        osc.stop(start + 0.13);
      });
    });
  }

  /**
   * Synthesize a descending failure tone for Game Over / timeout (SFX bus).
   */
  playFail() {
    this.#withReadySfxContext((ctx, now) => {
      [260, 185, 110].forEach((freq, idx) => {
        const start = now + idx * 0.09;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.24, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(start);
        osc.stop(start + 0.17);
      });
    });
  }

  #scheduleLowDrumHit(ctx, startTime, startFreq, endFreq, duration, peakGain) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration * 0.72);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.cueGain);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.015);
  }

  #scheduleSnareHit(ctx, startTime) {
    const bufferSize = Math.floor(ctx.sampleRate * 0.14);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i += 1) {
      output[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(2200, startTime);
    filter.Q.setValueAtTime(0.7, startTime);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.68, startTime);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.14);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.cueGain);
    noise.start(startTime);

    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = "triangle";
    bodyOsc.frequency.setValueAtTime(210, startTime);
    bodyOsc.frequency.exponentialRampToValueAtTime(115, startTime + 0.07);

    bodyGain.gain.setValueAtTime(0.62, startTime);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.085);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(this.cueGain);
    bodyOsc.start(startTime);
    bodyOsc.stop(startTime + 0.095);
  }

  #scheduleSharpPercHit(ctx, startTime) {
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1450, startTime);
    filter.Q.setValueAtTime(2.6, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(0.55, startTime + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.075);

    filter.connect(gain);
    gain.connect(this.cueGain);

    [920, 1380].forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, startTime);
      osc.connect(filter);
      osc.start(startTime);
      osc.stop(startTime + 0.085);
    });
  }

  #withReadyCueContext(fn) {
    if (!this.masterEnabled || this.cueVolume <= 0) return;
    this.#withReadyContext(fn);
  }

  #withReadySfxContext(fn) {
    if (!this.masterEnabled || this.sfxVolume <= 0) return;
    this.#withReadyContext(fn);
  }

  #withReadyContext(fn) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterEnabled) return;

    if (ctx.state === "running") {
      fn(ctx, ctx.currentTime);
      return;
    }

    ctx
      .resume()
      .then(() => {
        if (this.masterEnabled && ctx.state === "running") {
          fn(ctx, ctx.currentTime);
        }
      })
      .catch(() => {});
  }

  #clamp01(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.min(1, Math.max(0, num));
  }

  #applyGains() {
    if (!this.context || !this.masterGain || !this.cueGain || !this.sfxGain) return;
    const now = this.context.currentTime;
    this.masterGain.gain.setValueAtTime(this.masterEnabled ? 1 : 0, now);
    this.cueGain.gain.setValueAtTime(this.cueVolume, now);
    this.sfxGain.gain.setValueAtTime(this.sfxVolume, now);
  }

  #loadSettings() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_AUDIO_SETTINGS };
      const parsed = JSON.parse(raw);
      return {
        masterEnabled:
          typeof parsed.masterEnabled === "boolean"
            ? parsed.masterEnabled
            : DEFAULT_AUDIO_SETTINGS.masterEnabled,
        cueVolume:
          typeof parsed.cueVolume === "number"
            ? this.#clamp01(parsed.cueVolume)
            : DEFAULT_AUDIO_SETTINGS.cueVolume,
        sfxVolume:
          typeof parsed.sfxVolume === "number"
            ? this.#clamp01(parsed.sfxVolume)
            : DEFAULT_AUDIO_SETTINGS.sfxVolume,
      };
    } catch {
      return { ...DEFAULT_AUDIO_SETTINGS };
    }
  }

  #saveSettings() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.getSettings()));
    } catch {
      // Ignore storage errors in restricted/private browsing contexts
    }
  }
}
