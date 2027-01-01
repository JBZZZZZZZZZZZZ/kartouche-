export type MusicTrack = 'none' | 'menu' | 'countdown' | 'race';

const MUSIC_SRC: Record<Exclude<MusicTrack, 'none'> | 'finalLap', string> = {
  menu: '/musics/menu.mp3',
  countdown: '/musics/start-countdown.mp3',
  race: '/musics/race.mp3',
  finalLap: '/musics/final-lap.mp3',
};

const MUSIC_VOL = {
  menu: 0.34,
  countdown: 0.48,
  race: 0.3,
  raceDuck: 0.08,
  finalLap: 0.5,
};

export class KartAudio {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private userUnlocked = false;
  private musicPaused = false;
  private appHidden = false;
  private desiredMusic: MusicTrack = 'none';
  private musicEls: Partial<Record<keyof typeof MUSIC_SRC, HTMLAudioElement>> = {};
  private finalLapActive = false;
  private finalLapTimer: number | null = null;
  private finishMusicTimer: number | null = null;
  private countdownFadeTimer: number | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private driftOsc: OscillatorNode | null = null;
  private driftGain: GainNode | null = null;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.silenceLoops();
      this.pauseAllMusic();
    } else {
      this.syncMusicPlayback(false);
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
    this.syncMusicPlayback(false);
  }

  private getMusicEl(key: keyof typeof MUSIC_SRC): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    let el = this.musicEls[key];
    if (!el) {
      el = new Audio(MUSIC_SRC[key]);
      el.preload = key === 'race' ? 'auto' : 'metadata';
      el.loop = key === 'menu' || key === 'race';
      el.volume = MUSIC_VOL[key];
      if (key === 'finalLap') {
        el.addEventListener('ended', () => {
          this.onFinalLapEnded();
        });
      }
      this.musicEls[key] = el;
    }
    return el;
  }

  private clearMusicTimers(): void {
    if (this.finalLapTimer !== null) {
      window.clearTimeout(this.finalLapTimer);
      this.finalLapTimer = null;
    }
    if (this.finishMusicTimer !== null) {
      window.clearTimeout(this.finishMusicTimer);
      this.finishMusicTimer = null;
    }
    if (this.countdownFadeTimer !== null) {
      window.clearInterval(this.countdownFadeTimer);
      this.countdownFadeTimer = null;
    }
  }

  private clearFinishTimer(): void {
    if (this.finishMusicTimer !== null) {
      window.clearTimeout(this.finishMusicTimer);
      this.finishMusicTimer = null;
    }
  }

  private pauseEl(el: HTMLAudioElement | undefined, reset = false): void {
    if (!el) return;
    try {
      el.pause();
      if (reset) el.currentTime = 0;
    } catch {
      // Ignore media errors
    }
  }

  private pauseAllMusic(reset = false): void {
    this.pauseEl(this.musicEls.menu, reset);
    this.pauseEl(this.musicEls.countdown, reset);
    this.pauseEl(this.musicEls.race, reset);
    this.pauseEl(this.musicEls.finalLap, reset);
    if (reset) {
      this.finalLapActive = false;
      if (this.musicEls.race) {
        this.musicEls.race.playbackRate = 1.0;
        this.musicEls.race.volume = MUSIC_VOL.race;
      }
    }
  }

  private fadeOutCountdown(): void {
    const el = this.musicEls.countdown;
    if (!el || el.paused) return;
    if (this.countdownFadeTimer !== null) {
      window.clearInterval(this.countdownFadeTimer);
      this.countdownFadeTimer = null;
    }
    const startVol = el.volume;
    const steps = 8;
    let step = 0;
    this.countdownFadeTimer = window.setInterval(() => {
      step += 1;
      const ratio = Math.max(0, 1 - step / steps);
      el.volume = startVol * ratio;
      if (step >= steps) {
        if (this.countdownFadeTimer !== null) {
          window.clearInterval(this.countdownFadeTimer);
          this.countdownFadeTimer = null;
        }
        this.pauseEl(el, true);
        el.volume = MUSIC_VOL.countdown;
      }
    }, 65);
  }

  private safePlay(el: HTMLAudioElement): void {
    const p = el.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // Autoplay blocked until next user gesture; unlock() will retry.
      });
    }
  }

  private onFinalLapEnded(): void {
    if (this.finalLapTimer !== null) {
      window.clearTimeout(this.finalLapTimer);
      this.finalLapTimer = null;
    }
    this.finalLapActive = false;
    const race = this.musicEls.race;
    if (race) {
      race.playbackRate = 1.15;
      race.volume = MUSIC_VOL.race;
      if (this.desiredMusic === 'race' && this.enabled && this.userUnlocked && !this.musicPaused && !this.appHidden && race.paused) {
        this.safePlay(race);
      }
    }
  }

  private syncMusicPlayback(restart: boolean): void {
    if (!this.enabled || !this.userUnlocked || this.musicPaused || this.appHidden) {
      this.pauseAllMusic(false);
      return;
    }
    if (this.desiredMusic === 'none') {
      this.pauseAllMusic(true);
      return;
    }
    if (this.desiredMusic === 'menu') {
      this.pauseEl(this.musicEls.countdown, true);
      this.pauseEl(this.musicEls.race, true);
      this.pauseEl(this.musicEls.finalLap, true);
      this.finalLapActive = false;
      if (this.musicEls.race) {
        this.musicEls.race.playbackRate = 1.0;
        this.musicEls.race.volume = MUSIC_VOL.race;
      }
      const menu = this.getMusicEl('menu');
      if (menu) {
        menu.volume = MUSIC_VOL.menu;
        if (restart) menu.currentTime = 0;
        if (menu.paused) this.safePlay(menu);
      }
      return;
    }
    if (this.desiredMusic === 'countdown') {
      this.pauseEl(this.musicEls.menu, true);
      this.pauseEl(this.musicEls.race, true);
      this.pauseEl(this.musicEls.finalLap, true);
      this.finalLapActive = false;
      if (this.musicEls.race) {
        this.musicEls.race.playbackRate = 1.0;
        this.musicEls.race.volume = MUSIC_VOL.race;
      }
      const cd = this.getMusicEl('countdown');
      if (cd) {
        if (this.countdownFadeTimer !== null) {
          window.clearInterval(this.countdownFadeTimer);
          this.countdownFadeTimer = null;
        }
        cd.volume = MUSIC_VOL.countdown;
        if (restart) cd.currentTime = 0;
        if (cd.paused && !cd.ended) this.safePlay(cd);
      }
      return;
    }
    if (this.desiredMusic === 'race') {
      this.pauseEl(this.musicEls.menu, true);
      if (restart) {
        this.fadeOutCountdown();
      } else {
        this.pauseEl(this.musicEls.countdown, true);
      }
      const race = this.getMusicEl('race');
      if (race) {
        race.volume = this.finalLapActive ? MUSIC_VOL.raceDuck : MUSIC_VOL.race;
        if (restart) {
          race.playbackRate = 1.0;
          race.currentTime = 0;
          this.finalLapActive = false;
          race.volume = MUSIC_VOL.race;
        }
        if (race.paused) this.safePlay(race);
      }
      if (this.finalLapActive) {
        const fl = this.musicEls.finalLap;
        if (fl && fl.paused && !fl.ended) this.safePlay(fl);
      }
    }
  }

  setMusicTrack(track: MusicTrack, options?: { restart?: boolean }): void {
    this.clearFinishTimer();
    if (track === 'menu' || track === 'countdown' || track === 'none') {
      if (this.finalLapTimer !== null) {
        window.clearTimeout(this.finalLapTimer);
        this.finalLapTimer = null;
      }
      this.finalLapActive = false;
    }
    const changed = this.desiredMusic !== track;
    this.desiredMusic = track;
    if (track === 'race' && changed) {
      // Preload race track smoothly before calling sync
      this.getMusicEl('race');
    }
    this.syncMusicPlayback(Boolean(options?.restart) || changed);
  }

  scheduleMenuAfterFinish(delayMs = 1500): void {
    this.clearFinishTimer();
    this.desiredMusic = 'none';
    this.pauseAllMusic(true);
    this.finishMusicTimer = window.setTimeout(() => {
      this.finishMusicTimer = null;
      this.setMusicTrack('menu', { restart: true });
    }, delayMs);
  }

  triggerFinalLap(): void {
    if (this.desiredMusic !== 'race') return;
    if (this.finalLapActive) return;
    this.finalLapActive = true;
    const race = this.getMusicEl('race');
    if (race) {
      race.volume = MUSIC_VOL.raceDuck;
    }
    const fl = this.getMusicEl('finalLap');
    if (!fl || !this.enabled || !this.userUnlocked || this.musicPaused || this.appHidden) {
      if (race) {
        race.playbackRate = 1.15;
        race.volume = MUSIC_VOL.race;
      }
      this.finalLapActive = false;
      return;
    }
    fl.currentTime = 0;
    fl.volume = MUSIC_VOL.finalLap;
    this.safePlay(fl);
    if (this.finalLapTimer !== null) {
      window.clearTimeout(this.finalLapTimer);
    }
    this.finalLapTimer = window.setTimeout(() => {
      this.onFinalLapEnded();
    }, 5400);
  }

  setMusicPaused(paused: boolean): void {
    if (this.musicPaused === paused) return;
    this.musicPaused = paused;
    if (paused) {
      this.pauseAllMusic(false);
    } else {
      this.syncMusicPlayback(false);
    }
  }

  setAppHidden(hidden: boolean): void {
    if (this.appHidden === hidden) return;
    this.appHidden = hidden;
    if (hidden) {
      this.pauseAllMusic(false);
    } else {
      this.syncMusicPlayback(false);
    }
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
    const cd = this.musicEls.countdown;
    if (cd && !cd.paused && !cd.ended) {
      // Real start-countdown.mp3 is playing; skip synth beep to avoid clash.
      return;
    }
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

  playHitConfirm(isBanana = false): void {
    if (isBanana) {
      // Cheeky upbeat two-note ping when someone slips on your banana!
      this.tone(784, 0.09, 'triangle', 0.065, 1046);
      setTimeout(() => this.tone(1175, 0.14, 'sine', 0.065, 1568), 75);
    } else {
      // Crisp arcade shell-hit confirmation pop
      this.tone(660, 0.08, 'triangle', 0.07, 990);
      setTimeout(() => this.tone(1320, 0.12, 'triangle', 0.06), 60);
    }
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
    this.clearMusicTimers();
    this.pauseAllMusic(true);
    Object.values(this.musicEls).forEach((el) => {
      if (!el) return;
      try {
        el.src = '';
        el.load();
      } catch {
        // Ignore cleanup errors
      }
    });
    this.musicEls = {};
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
