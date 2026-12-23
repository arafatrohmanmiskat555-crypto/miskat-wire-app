export type RingtonePreset = 'classic' | 'chime' | 'pulse' | 'soft' | 'marimba' | 'silent';

export const DEFAULT_CALL_RINGTONE_URL =
  '/assets/aistudio/Funny___message_ringtone__Cute_message_notification_tone_M4A_128K__8247dd4c.m4a';

class SoundController {
  private ctx: AudioContext | null = null;
  private ringInterval: number | null = null;
  private customAudio: HTMLAudioElement | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isRinging(): boolean {
    return this.ringInterval !== null || this.customAudio !== null;
  }

  public playTone(freq: number, durationMs: number, volume = 0.08): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationMs / 1000);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + durationMs / 1000 + 0.02);
    } catch {
      // Ignore audio autoplay restrictions
    }
  }

  public playDualTone(freqs: [number, number], durationMs: number, volume = 0.065): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + 0.03);
      gain.gain.setValueAtTime(volume, ctx.currentTime + Math.max(0.05, durationMs / 1000 - 0.06));
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationMs / 1000);
      gain.connect(ctx.destination);

      for (const freq of freqs) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        osc.connect(gain);
        osc.start();
        osc.stop(ctx.currentTime + durationMs / 1000 + 0.02);
      }
    } catch {
      // Ignore audio autoplay restrictions
    }
  }

  public vibrate(pattern: number | number[] = 120): void {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore vibration block
      }
    }
  }

  public playMessagePing(preset: RingtonePreset = 'classic', vibrate = true): void {
    if (preset === 'silent') {
      if (vibrate) this.vibrate(60);
      return;
    }
    if (preset === 'chime') {
      this.playTone(784, 90, 0.05);
      setTimeout(() => this.playTone(988, 120, 0.05), 90);
    } else if (preset === 'pulse') {
      this.playTone(540, 80, 0.05);
      setTimeout(() => this.playTone(540, 80, 0.05), 110);
    } else if (preset === 'soft') {
      this.playTone(587.33, 180, 0.035);
    } else if (preset === 'marimba') {
      this.playTone(523.25, 90, 0.05);
      setTimeout(() => this.playTone(659.25, 90, 0.05), 80);
      setTimeout(() => this.playTone(783.99, 130, 0.05), 160);
    } else {
      this.playTone(660, 110, 0.05);
      setTimeout(() => this.playTone(880, 140, 0.04), 90);
    }
    if (vibrate) {
      this.vibrate(60);
    }
  }

  public previewRingtone(
    preset: RingtonePreset = 'classic',
    vibrate = true,
    customRingtoneUrl?: string | null,
  ): void {
    this.stopRingtone();
    const resolvedUrl =
      customRingtoneUrl === undefined && preset === 'classic'
        ? DEFAULT_CALL_RINGTONE_URL
        : customRingtoneUrl;
    if (resolvedUrl) {
      try {
        const audio = new Audio(resolvedUrl);
        audio.volume = 0.85;
        this.customAudio = audio;
        audio.play().catch(() => this.playMessagePing(preset, vibrate));
        window.setTimeout(() => {
          if (this.customAudio === audio) {
            this.stopRingtone();
          }
        }, 4500);
        return;
      } catch {
        // Fallback below
      }
    }
    this.startRingtone('incoming', preset, vibrate, null);
    window.setTimeout(() => this.stopRingtone(), 2400);
  }

  public startRingtone(
    mode: 'incoming' | 'outgoing',
    preset: RingtonePreset = 'classic',
    vibrate = true,
    customRingtoneUrl?: string | null,
  ): void {
    this.stopRingtone();

    const resolvedIncomingUrl =
      mode === 'incoming' && preset !== 'silent'
        ? customRingtoneUrl === undefined
          ? DEFAULT_CALL_RINGTONE_URL
          : customRingtoneUrl
        : null;

    if (mode === 'incoming' && resolvedIncomingUrl) {
      try {
        const audio = new Audio(resolvedIncomingUrl);
        audio.loop = true;
        audio.volume = 0.9;
        this.customAudio = audio;
        audio.play().catch(() => {
          // Fallback to synthesized tone if browser blocks custom audio autoplay
          this.customAudio = null;
          this.startRingtone(mode, preset, vibrate, null);
        });
        if (vibrate) {
          this.vibrate([240, 160, 240]);
          this.ringInterval = window.setInterval(() => this.vibrate([240, 160, 240]), 2200);
        }
        return;
      } catch {
        // Fallback to synthesized tone
      }
    }

    const playCycle = () => {
      if (mode === 'incoming') {
        if (preset !== 'silent') {
          if (preset === 'chime') {
            this.playTone(659.25, 180, 0.08);
            setTimeout(() => this.playTone(783.99, 180, 0.08), 190);
            setTimeout(() => this.playTone(987.77, 240, 0.08), 380);
          } else if (preset === 'pulse') {
            this.playTone(587.33, 140, 0.08);
            setTimeout(() => this.playTone(587.33, 140, 0.08), 200);
            setTimeout(() => this.playTone(587.33, 140, 0.08), 400);
          } else if (preset === 'soft') {
            this.playTone(440, 320, 0.05);
            setTimeout(() => this.playTone(554.37, 320, 0.05), 340);
          } else if (preset === 'marimba') {
            this.playTone(523.25, 110, 0.08);
            setTimeout(() => this.playTone(659.25, 110, 0.08), 120);
            setTimeout(() => this.playTone(783.99, 110, 0.08), 240);
            setTimeout(() => this.playTone(1046.5, 220, 0.08), 360);
          } else {
            this.playTone(523.25, 220, 0.08);
            setTimeout(() => this.playTone(659.25, 260, 0.08), 240);
          }
        }
        if (vibrate) {
          this.vibrate([220, 140, 220]);
        }
      } else {
        // Classic WhatsApp / carrier outgoing ringback sound ("tuuu... tuuu...")
        this.playDualTone([440, 480], 900, 0.075);
      }
    };
    playCycle();
    this.ringInterval = window.setInterval(playCycle, mode === 'incoming' ? 2200 : 2500);
  }

  public stopRingtone(): void {
    if (this.ringInterval !== null) {
      window.clearInterval(this.ringInterval);
      this.ringInterval = null;
    }
    if (this.customAudio) {
      try {
        this.customAudio.pause();
        this.customAudio.currentTime = 0;
      } catch {
        // Ignore
      }
      this.customAudio = null;
    }
  }
}

export const soundController = new SoundController();
