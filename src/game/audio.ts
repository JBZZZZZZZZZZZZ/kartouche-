export class KartAudio {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private userUnlocked = false;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private driftOsc: OscillatorNode | null = null;
  private driftGain: GainNode | null = null;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.silenceLoops();
    }
  }

  private ensureCtx(): AudioContext | null {
    if (!this.enabled || !this.userUnlocked || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock(): void {
    this.userUnlocked = true;
    this.ensureCtx();
  }

  updateEngine(speedRatio: number, drifting: boolean, driftTier: number, boosting: boolean): void {
    if (!this.enabled || !this.userUnlocked) {
      this.silenceLoops();
      return;
    }
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    if (!this.engineOsc || !this.engineGain) {
      this.engineOsc = ctx.createOscillator();
      this.engineGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 65;
      this.engineGain.gain.value = 0.0001;
      this.engineOsc.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(ctx.destination);
      this.engineOsc.start();
    }

    const clamped = Math.max(0, Math.min(1.5, speedRatio));
    const targetFreq = 62 + clamped * 115 + (boosting ? 45 : 0);
    const targetGain = 0.018 + Math.min(1, clamped) * 0.022;
    this.engineOsc.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.05);
    this.engineGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.08);

    // Drift tire-charge hum
    if (!this.driftOsc || !this.driftGain) {
      this.driftOsc = ctx.createOscillator();
      this.driftGain = ctx.createGain();
      this.driftOsc.type = 'triangle';
      this.driftGain.gain.value = 0.0001;
      this.driftOsc.connect(this.driftGain);
      this.driftGain.connect(ctx.destination);
      this.driftOsc.start();
    }
    if (drifting) {
      const df = 280 + driftTier * 155;
      this.driftOsc.frequency.setTargetAtTime(df, ctx.currentTime, 0.05);
      this.driftGain.gain.setTargetAtTime(0.016, ctx.currentTime, 0.05);
    } else {
      this.driftGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
    }
  }

  silenceLoops(): void {
    const t = this.ctx?.currentTime ?? 0;
    this.engineGain?.gain.setTargetAtTime(0.0001, t, 0.04);
    this.driftGain?.gain.setTargetAtTime(0.0001, t, 0.04);
  }

  private tone(freq: number, durSec: number, type: OscillatorType, vol: number, endFreq?: number): void {
    const ctx = this.ensureCtx();
    if (!ctx || ctx.state !== 'running') return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), ctx.currentTime + durSec);
    }
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(vol, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durSec + 0.02);
  }

  playCountdown(go: boolean): void {
    if (go) {
      this.tone(880, 0.38, 'triangle', 0.085, 1180);
    } else {
      this.tone(440, 0.16, 'triangle', 0.06);
    }
  }

  playCoin(): void {
    this.tone(988, 0.08, 'sine', 0.06, 1318);
    setTimeout(() => this.tone(1318, 0.12, 'sine', 0.05), 55);
  }

  playBoost(tier = 2): void {
    const base = 240 + tier * 90;
    this.tone(base, 0.28, 'sawtooth', 0.055, base * 2.1);
  }

  playItemPickup(): void {
    this.tone(520, 0.09, 'triangle', 0.06, 780);
  }

  playMushroom(): void {
    this.tone(330, 0.14, 'triangle', 0.065, 660);
    setTimeout(() => this.tone(520, 0.28, 'sawtooth', 0.055, 1180), 60);
  }

  playBananaDrop(): void {
    this.tone(420, 0.09, 'sine', 0.06, 210);
    setTimeout(() => this.tone(240, 0.12, 'triangle', 0.05, 120), 60);
  }

  playShellLaunch(): void {
    this.tone(760, 0.14, 'square', 0.048, 280);
    setTimeout(() => this.tone(440, 0.12, 'triangle', 0.045, 680), 50);
  }

  playShellBounce(): void {
    this.tone(620, 0.075, 'triangle', 0.05, 980);
  }

  playShield(): void {
    this.tone(420, 0.22, 'sine', 0.065, 840);
  }

  playMagnet(): void {
    this.tone(360, 0.16, 'sine', 0.06, 720);
    setTimeout(() => this.tone(720, 0.2, 'triangle', 0.05, 1080), 80);
  }

  playEmp(): void {
    this.tone(260, 0.32, 'sawtooth', 0.065, 58);
    setTimeout(() => this.tone(780, 0.18, 'sine', 0.045, 160), 40);
  }

  playCurse(): void {
    this.tone(620, 0.22, 'sawtooth', 0.05, 220);
    setTimeout(() => this.tone(440, 0.28, 'square', 0.04, 150), 90);
  }

  playImpact(strength = 0.7): void {
    const vol = 0.03 + strength * 0.05;
    this.tone(135, 0.12, 'sawtooth', vol, 55);
  }

  playWallBounce(strength = 0.6): void {
    const vol = 0.025 + strength * 0.04;
    this.tone(180, 0.09, 'square', vol, 72);
  }

  playFall(): void {
    this.tone(480, 0.42, 'sine', 0.055, 110);
  }

  playRecover(): void {
    this.tone(320, 0.14, 'triangle', 0.06, 640);
    setTimeout(() => this.tone(640, 0.16, 'triangle', 0.055, 880), 95);
  }

  playSpinout(): void {
    this.tone(540, 0.35, 'sawtooth', 0.06, 120);
  }

  playLap(): void {
    this.tone(587.33, 0.12, 'triangle', 0.07);
    setTimeout(() => this.tone(783.99, 0.14, 'triangle', 0.07), 90);
    setTimeout(() => this.tone(1046.5, 0.24, 'triangle', 0.08), 180);
  }

  playFinish(won: boolean): void {
    const notes = won ? [523, 659, 784, 1046] : [392, 440, 523];
    notes.forEach((n, i) => {
      setTimeout(() => this.tone(n, 0.24, 'triangle', 0.075), i * 110);
    });
  }

  playRedShell(): void {
    this.tone(860, 0.14, 'sawtooth', 0.055, 420);
    setTimeout(() => this.tone(640, 0.15, 'square', 0.04, 920), 60);
  }

  playBlueShell(): void {
    this.tone(520, 0.28, 'sawtooth', 0.065, 1180);
    setTimeout(() => this.tone(1040, 0.22, 'triangle', 0.055, 480), 120);
  }

  playExplosion(): void {
    this.tone(150, 0.34, 'sawtooth', 0.09, 42);
    setTimeout(() => this.tone(95, 0.28, 'square', 0.06, 38), 35);
  }

  playStar(): void {
    const notes = [523, 659, 784, 988, 1175];
    notes.forEach((n, i) => setTimeout(() => this.tone(n, 0.12, 'triangle', 0.06), i * 55));
  }

  playBulletBill(): void {
    this.tone(210, 0.36, 'sawtooth', 0.075, 580);
    setTimeout(() => this.tone(420, 0.24, 'square', 0.045, 760), 90);
  }

  playFeather(): void {
    this.tone(460, 0.2, 'sine', 0.065, 1280);
  }

  playIce(): void {
    this.tone(1260, 0.12, 'triangle', 0.055, 680);
    setTimeout(() => this.tone(940, 0.16, 'sine', 0.05, 1520), 45);
  }

  playKamek(): void {
    this.tone(660, 0.14, 'sine', 0.06, 1320);
    setTimeout(() => this.tone(990, 0.16, 'triangle', 0.055, 440), 75);
    setTimeout(() => this.tone(520, 0.2, 'sawtooth', 0.045, 1100), 150);
  }

  playParry(): void {
    this.tone(920, 0.09, 'square', 0.05, 1560);
    setTimeout(() => this.tone(640, 0.08, 'triangle', 0.045, 1020), 40);
  }

  playStall(): void {
    this.tone(140, 0.22, 'sawtooth', 0.065, 65);
    setTimeout(() => this.tone(110, 0.2, 'square', 0.05, 52), 110);
  }

  playTrick(): void {
    this.tone(620, 0.11, 'triangle', 0.065, 1040);
    setTimeout(() => this.tone(880, 0.14, 'sine', 0.06, 1320), 70);
  }

  playBalloonPop(): void {
    this.tone(680, 0.08, 'sawtooth', 0.075, 120);
  }

  dispose(): void {
    try {
      this.engineOsc?.stop();
      this.driftOsc?.stop();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.engineOsc = null;
    this.driftOsc = null;
    this.ctx = null;
  }
}
