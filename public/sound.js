(() => {
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    playTone(freq, duration = 0.12, type = 'sine', volume = 0.14, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    cardFlip() {
      this.playTone(320, 0.07, 'triangle', 0.14, 0);
      this.playTone(540, 0.1, 'sine', 0.15, 0.06);
    }

    joinPop() {
      this.playTone(440, 0.08, 'sine', 0.12, 0);
      this.playTone(660, 0.12, 'sine', 0.14, 0.07);
    }

    myTurn() {
      this.playTone(523.25, 0.1, 'triangle', 0.16, 0);
      this.playTone(659.25, 0.1, 'triangle', 0.16, 0.09);
      this.playTone(783.99, 0.18, 'triangle', 0.18, 0.18);
    }

    hitAlert() {
      this.playTone(392, 0.12, 'sawtooth', 0.12, 0);
      this.playTone(311, 0.22, 'sawtooth', 0.12, 0.12);
    }

    rouletteTick() {
      this.playTone(720, 0.035, 'square', 0.06, 0);
    }

    kingFanfare() {
      this.playTone(523.25, 0.14, 'triangle', 0.18, 0);
      this.playTone(659.25, 0.14, 'triangle', 0.18, 0.12);
      this.playTone(783.99, 0.14, 'triangle', 0.18, 0.24);
      this.playTone(1046.5, 0.35, 'triangle', 0.2, 0.36);
    }

    jAlarm() {
      this.playTone(880, 0.14, 'square', 0.14, 0);
      this.playTone(660, 0.14, 'square', 0.14, 0.15);
      this.playTone(880, 0.14, 'square', 0.14, 0.3);
      this.playTone(1046, 0.25, 'square', 0.16, 0.45);
    }
  }

  class VoiceAnnouncer {
    constructor() {
      this.enabled = true;
      this.unlocked = false;
      this.audio = typeof Audio !== 'undefined' ? new Audio() : null;
      this.thaiVoice = null;
      this.supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
      if (this.supported) {
        this.loadVoices();
        window.speechSynthesis.onvoiceschanged = () => this.loadVoices();
      }
    }

    loadVoices() {
      if (!this.supported) return;
      const voices = window.speechSynthesis.getVoices() || [];
      this.thaiVoice =
        voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('th')) || null;
    }

    unlock() {
      if (this.unlocked) return;
      this.unlocked = true;
      // Prime HTML5 Audio element on iPad/iOS Safari inside user gesture
      if (this.audio) {
        try {
          this.audio.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
          this.audio.play().catch(() => {});
        } catch (_) {}
      }
    }

    toggle() {
      this.enabled = !this.enabled;
      if (!this.enabled) this.stop();
      return this.enabled;
    }

    stop() {
      if (this.audio) {
        try {
          this.audio.pause();
          this.audio.currentTime = 0;
        } catch (_) {}
      }
      if (this.supported) {
        try { window.speechSynthesis.cancel(); } catch (_) {}
      }
    }

    speak(text) {
      if (!this.enabled || !text) return;
      const clean = String(text).replace(/\s+/g, ' ').trim();
      if (!clean) return;

      this.stop();

      // Primary: Server-side Thai Neural/Google MP3 TTS (always Thai on Windows & iPad!)
      if (this.audio) {
        this.audio.src = `/api/tts?text=${encodeURIComponent(clean)}`;
        this.audio.play().catch(() => {
          this.fallbackSpeech(clean);
        });
        return;
      }

      this.fallbackSpeech(clean);
    }

    fallbackSpeech(text) {
      if (!this.supported) return;
      if (!this.thaiVoice) this.loadVoices();
      if (!this.thaiVoice) return; // Never speak Thai text with an English voice
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'th-TH';
        utter.voice = this.thaiVoice;
        window.speechSynthesis.speak(utter);
      } catch (_) {}
    }
  }

  window.OhanaSound = new SoundEngine();
  window.OhanaVoice = new VoiceAnnouncer();
})();
