// Sintetizador 8-bit em Web Audio API (zero dependências externas, 100% offline)
window.DaijiroSound = (() => {
  let ctx = null;
  let enabled = true;

  function ensureCtx() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, startOffset, duration, type, peakGain) {
    const audio = ensureCtx();
    if (!audio) return;
    const now = audio.currentTime + startOffset;
    const osc = audio.createOscillator();
    const gain = audio.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(audio.destination);

    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  return {
    setEnabled(val) {
      enabled = Boolean(val);
    },
    isEnabled() {
      return enabled;
    },
    playEnter() {
      if (!enabled) return;
      playTone(523.25, 0.0, 0.055, "square", 0.04);
      playTone(783.99, 0.045, 0.09, "triangle", 0.065);
    },
    playPet() {
      if (!enabled) return;
      // Soft warm purr-chime
      playTone(587.33, 0.0, 0.065, "triangle", 0.048);
      playTone(783.99, 0.055, 0.075, "triangle", 0.05);
      playTone(1046.5, 0.115, 0.11, "sine", 0.045);
    },
    playSip() {
      if (!enabled) return;
      playTone(392.0, 0.0, 0.06, "sine", 0.04);
      playTone(523.25, 0.07, 0.08, "triangle", 0.045);
    },
    playSnack() {
      if (!enabled) return;
      playTone(523.25, 0.0, 0.045, "triangle", 0.05);
      playTone(659.25, 0.06, 0.045, "triangle", 0.05);
      playTone(783.99, 0.12, 0.09, "triangle", 0.055);
    },
    playSave() {
      if (!enabled) return;
      playTone(587.33, 0.0, 0.05, "triangle", 0.04);
      playTone(880.0, 0.05, 0.1, "triangle", 0.045);
    },
    playMilestone() {
      if (!enabled) return;
      playTone(523.25, 0.0, 0.08, "triangle", 0.045);
      playTone(659.25, 0.08, 0.08, "triangle", 0.05);
      playTone(783.99, 0.16, 0.08, "triangle", 0.055);
      playTone(1046.5, 0.24, 0.16, "sine", 0.055);
    },
    playBlock() {
      if (!enabled) return;
      playTone(196.0, 0.0, 0.06, "square", 0.03);
    },
    playPomodoroStart() {
      if (!enabled) return;
      playTone(440.0, 0.0, 0.06, "triangle", 0.05);
      playTone(587.33, 0.055, 0.09, "triangle", 0.06);
    },
    playPomodoroEnd() {
      if (!enabled) return;
      playTone(523.25, 0.0, 0.09, "triangle", 0.06);
      playTone(659.25, 0.09, 0.09, "triangle", 0.06);
      playTone(783.99, 0.18, 0.18, "triangle", 0.07);
    },
  };
})();
