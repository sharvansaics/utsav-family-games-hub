'use strict';

/**
 * Utsav Hub Sound & Voice Engine
 * 100% synthesized via Web Audio API — zero external MP3 dependencies, instant playback.
 */
window.UtsavSound = (() => {
  let ctx = null;
  let muted = false;
  let voiceEnabled = true;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, duration = 0.14, type = 'sine', gainVal = 0.12, delay = 0) {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function pop() {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.08);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  function ballDraw() {
    playTone(523.25, 0.12, 'triangle', 0.12, 0);
    playTone(659.25, 0.18, 'sine', 0.11, 0.07);
  }

  function winFanfare() {
    playTone(523.25, 0.16, 'triangle', 0.14, 0);
    playTone(659.25, 0.16, 'triangle', 0.14, 0.09);
    playTone(783.99, 0.2, 'triangle', 0.15, 0.18);
    playTone(1046.5, 0.45, 'sine', 0.16, 0.28);
  }

  function correct() {
    playTone(587.33, 0.12, 'sine', 0.13, 0);
    playTone(880, 0.26, 'triangle', 0.13, 0.09);
  }

  function wrong() {
    playTone(240, 0.18, 'sawtooth', 0.06, 0);
    playTone(185, 0.24, 'sawtooth', 0.06, 0.11);
  }

  function tick() {
    playTone(900, 0.04, 'sine', 0.05, 0);
  }

  function joinChime() {
    playTone(660, 0.1, 'sine', 0.07, 0);
    playTone(990, 0.14, 'sine', 0.06, 0.06);
  }

  function tumbleTick() {
    playTone(420 + Math.random() * 240, 0.045, 'triangle', 0.06, 0);
  }

  function streakUp() {
    playTone(659.25, 0.1, 'triangle', 0.12, 0);
    playTone(880, 0.12, 'triangle', 0.13, 0.07);
    playTone(1174.66, 0.24, 'sine', 0.14, 0.14);
  }

  function grandFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, i) => playTone(n, i === notes.length - 1 ? 0.65 : 0.18, 'triangle', 0.14, i * 0.08));
  }

  function speakNumber(num, nickname) {
    if (muted || !voiceEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const phrase = nickname ? `${nickname}, number ${num}` : `Number ${num}`;
      const utter = new SpeechSynthesisUtterance(phrase);
      utter.rate = 1.02;
      utter.pitch = 1.05;
      utter.volume = 0.9;
      window.speechSynthesis.speak(utter);
    } catch (_) {
      // Ignore speech synthesis errors on restricted browsers
    }
  }

  function toggleMute() {
    muted = !muted;
    if (muted && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    return muted;
  }

  function toggleVoice() {
    voiceEnabled = !voiceEnabled;
    if (!voiceEnabled && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    return voiceEnabled;
  }

  return {
    pop,
    ballDraw,
    winFanfare,
    grandFanfare,
    streakUp,
    tumbleTick,
    correct,
    wrong,
    tick,
    joinChime,
    speakNumber,
    toggleMute,
    toggleVoice,
    isMuted: () => muted,
    isVoiceEnabled: () => voiceEnabled,
  };
})();
