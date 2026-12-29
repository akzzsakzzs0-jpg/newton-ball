/**
 * G0403: Newton Ball - Assets & Procedural Audio Engine
 * Manages SVG asset references and zero-dependency Web Audio sound effects.
 */
(function (global) {
  "use strict";

  const IMAGE_PATHS = {
    logo: "assets/logo.svg",
    favicon: "assets/favicon.svg",
    pattern: "assets/bg-pattern.svg",
  };

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.lastClackTime = 0;
    }

    unlock() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    playClack(speed = 150) {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;

      const now = this.ctx.currentTime;
      if (now - this.lastClackTime < 0.042) return;
      this.lastClackTime = now;

      const intensity = Math.max(0.08, Math.min(1, speed / 420));

      // Metallic sphere ring (dual harmonic sine burst)
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc1.type = "triangle";
      osc2.type = "sine";
      osc1.frequency.setValueAtTime(1650 + Math.random() * 140, now);
      osc2.frequency.setValueAtTime(3420 + Math.random() * 260, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.24 * intensity, now + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14 + intensity * 0.08);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(this.ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.24);
      osc2.stop(now + 0.24);
    }

    playHit(isPerfect = false) {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      const now = this.ctx.currentTime;
      const notes = isPerfect ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];

      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = now + idx * 0.055;

        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(isPerfect ? 0.14 : 0.1, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(start);
        osc.stop(start + 0.42);
      });
    }

    playMiss() {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(115, now + 0.24);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    }

    playLevelClear() {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      const now = this.ctx.currentTime;
      const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];

      chord.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const t = now + i * 0.08;

        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.6);
      });
    }
  }

  function preloadImages() {
    const cache = {};
    Object.keys(IMAGE_PATHS).forEach((key) => {
      const img = new Image();
      img.src = IMAGE_PATHS[key];
      cache[key] = img;
    });
    return cache;
  }

  global.NewtonAssets = {
    IMAGE_PATHS,
    SoundEngine,
    preloadImages,
  };
})(window);
