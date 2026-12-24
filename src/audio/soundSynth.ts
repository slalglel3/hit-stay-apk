// Offline Web Audio API sound synthesizer & safe haptics helper.
// Zero external audio assets, lazy AudioContext creation, safe in Node/SSR/restricted WebViews.

type AudioContextConstructor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

class SoundSynthesizer {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled: boolean = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    try {
      if (!this.ctx) {
        const AudioCtx = getAudioContextConstructor();
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    try {
      if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
        return this.noiseBuffer;
      }
      const length = Math.max(1, Math.floor(ctx.sampleRate * 0.12));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        // Gentle decaying white noise for paper/card texture
        const env = 1 - i / length;
        data[i] = (Math.random() * 2 - 1) * env;
      }
      this.noiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  private canPlay(overrideEnabled?: boolean): boolean {
    return overrideEnabled ?? this.enabled;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      // Prime audio graph on strict mobile WebViews with a silent 1-sample buffer
      const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    } catch {
      // Ignore unlock failures on restricted devices
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    volume: number,
    type: OscillatorType = 'sine',
    delay: number = 0,
    ctxOverride?: AudioContext,
  ): void {
    const ctx = ctxOverride ?? this.ensureContext();
    if (!ctx) return;
    try {
      const startTime = ctx.currentTime + delay;
      const endTime = startTime + duration;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freqStart), startTime);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), endTime);
      }

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(volume, startTime + Math.min(0.008, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, endTime);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(endTime + 0.01);
    } catch {
      // Ignore audio errors
    }
  }

  public playButtonTap(overrideEnabled?: boolean): void {
    if (!this.canPlay(overrideEnabled)) return;
    this.playTone(680, 420, 0.045, 0.12, 'sine');
  }

  public playCardDeal(overrideEnabled?: boolean): void {
    if (!this.canPlay(overrideEnabled)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const buffer = this.ensureNoiseBuffer(ctx);
      if (!buffer) return;

      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(950, now + 0.085);
      filter.Q.setValueAtTime(1.4, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start(now);
      source.stop(now + 0.1);
    } catch {
      // Ignore audio errors
    }
  }

  public playDieRoll(overrideEnabled?: boolean): void {
    if (!this.canPlay(overrideEnabled)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Four slowing wooden-die clacks
    const delays = [0, 0.055, 0.125, 0.215];
    const freqs = [920, 760, 640, 520];
    delays.forEach((delay, idx) => {
      const vol = 0.16 - idx * 0.025;
      this.playTone(freqs[idx], freqs[idx] * 0.52, 0.042, vol, 'triangle', delay, ctx);
    });
  }

  public playChipClick(overrideEnabled?: boolean): void {
    if (!this.canPlay(overrideEnabled)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Crisp ceramic chip double-tap
    this.playTone(1950, 1480, 0.032, 0.14, 'triangle', 0, ctx);
    this.playTone(2680, 2120, 0.028, 0.11, 'sine', 0.036, ctx);
  }

  public playHit(overrideEnabled?: boolean): void {
    if (!this.canPlay(overrideEnabled)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playCardDeal(overrideEnabled);
    this.playTone(440, 660, 0.09, 0.16, 'triangle', 0.01, ctx);
  }

  public playStay(overrideEnabled?: boolean): void {
    if (!this.canPlay(overrideEnabled)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Grounded two-step lock tone
    this.playTone(280, 240, 0.075, 0.2, 'triangle', 0, ctx);
    this.playTone(220, 180, 0.11, 0.18, 'sine', 0.065, ctx);
  }

  public playFold(overrideEnabled?: boolean): void {
    if (!this.canPlay(overrideEnabled)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(340, 130, 0.14, 0.16, 'sine', 0, ctx);
  }

  public playBust(overrideEnabled?: boolean): void {
    if (!this.canPlay(overrideEnabled)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Tense dissonant low warning
    this.playTone(185, 118, 0.24, 0.22, 'sawtooth', 0, ctx);
    this.playTone(174.61, 108, 0.26, 0.18, 'triangle', 0.03, ctx);
  }

  public playWin(overrideEnabled?: boolean): void {
    if (!this.canPlay(overrideEnabled)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Warm gold noir C major arpeggio
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone(freq, freq, 0.24, 0.16, 'triangle', idx * 0.075, ctx);
    });
  }

  public playLose(overrideEnabled?: boolean): void {
    if (!this.canPlay(overrideEnabled)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Soft descending minor cadence
    const notes = [392.0, 349.23, 311.13, 261.63];
    notes.forEach((freq, idx) => {
      this.playTone(freq, freq * 0.96, 0.22, 0.13, 'sine', idx * 0.095, ctx);
    });
  }

  public playChipLanding(stepIndex: number, overrideEnabled?: boolean): void {
    if (!this.canPlay(overrideEnabled)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const clampedStep = Math.min(Math.max(0, Math.floor(stepIndex)), 7);
    const freq = 1950 + clampedStep * 85;
    this.playTone(freq, freq * 0.78, 0.036, 0.13, 'triangle', 0, ctx);
    this.playTone(freq * 1.35, freq * 1.05, 0.026, 0.075, 'sine', 0.012, ctx);
  }

  public playSplitChime(overrideEnabled?: boolean): void {
    if (!this.canPlay(overrideEnabled)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Gentle dual chime for tie split / all-bust redistribution
    this.playTone(659.25, 659.25, 0.28, 0.12, 'sine', 0, ctx);
    this.playTone(987.77, 987.77, 0.34, 0.11, 'triangle', 0.085, ctx);
  }

  public playChampionFanfare(overrideEnabled?: boolean): void {
    if (!this.canPlay(overrideEnabled)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Warm low C3 pad underpinning the celebratory arpeggio
    this.playTone(130.81, 130.81, 0.95, 0.14, 'triangle', 0, ctx);
    this.playTone(196.0, 196.0, 0.9, 0.08, 'sine', 0.02, ctx);
    // Bright C5 - E5 - G5 - B5 - C6 - E6 ascending arpeggio
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51];
    notes.forEach((freq, idx) => {
      const dur = idx === notes.length - 1 ? 0.56 : 0.24;
      this.playTone(freq, freq, dur, 0.16, 'triangle', idx * 0.075, ctx);
    });
  }
}

export const soundSynth = new SoundSynthesizer();

export function setSoundEnabled(enabled: boolean): void {
  soundSynth.setEnabled(enabled);
}

export function triggerHaptic(pattern: number | number[], enabled: boolean): void {
  if (!enabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported vibration errors
  }
}
