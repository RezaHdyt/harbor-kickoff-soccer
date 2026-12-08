// Synthesised match sounds with WebAudio: referee whistle, boot on ball, post ping,
// crowd swell on a goal. No audio files; every sound is built from oscillators and
// filtered noise, and everything is silent until the first user gesture unlocks audio.

export function createMatchAudio() {
  let context = null;
  let master = null;

  function ensureAudioContext() {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return true;
    }
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return false;
      context = new AudioCtor();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
      return true;
    } catch {
      return false;
    }
  }

  function playTone({ type = 'sine', from = 440, to = null, seconds = 0.15, volume = 0.3, delay = 0 }) {
    if (!context) return;
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    if (to !== null) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    oscillator.connect(gain).connect(master);
    oscillator.start(start);
    oscillator.stop(start + seconds + 0.02);
  }

  function playNoiseBurst({ seconds = 0.4, volume = 0.25, from = 400, to = 1200, delay = 0 }) {
    if (!context) return;
    const start = context.currentTime + delay;
    const frames = Math.max(1, Math.floor(context.sampleRate * seconds));
    const buffer = context.createBuffer(1, frames, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + seconds);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + seconds * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    source.connect(filter).connect(gain).connect(master);
    source.start(start);
  }

  return {
    /** Call from a click or key press so the browser allows sound. */
    unlockAudio() {
      ensureAudioContext();
    },
    /** One short whistle blast (kickoff, restarts); three for full time. */
    playWhistle(blasts = 1) {
      if (!ensureAudioContext()) return;
      for (let i = 0; i < blasts; i += 1) {
        playTone({ type: 'square', from: 2350, to: 2100, seconds: 0.22, volume: 0.12, delay: i * 0.3 });
        playTone({ type: 'square', from: 3150, to: 2900, seconds: 0.22, volume: 0.05, delay: i * 0.3 });
      }
    },
    /** Boot meeting ball; harder kicks thump lower and louder. */
    playKick(power = 0.5) {
      if (!ensureAudioContext()) return;
      playTone({ type: 'sine', from: 150 - power * 50, to: 55, seconds: 0.12, volume: 0.25 + power * 0.3 });
      playNoiseBurst({ seconds: 0.06, volume: 0.08 + power * 0.1, from: 900, to: 300 });
    },
    /** The metallic ping of ball on post or bar. */
    playPostPing() {
      if (!ensureAudioContext()) return;
      playTone({ type: 'triangle', from: 1900, to: 1500, seconds: 0.35, volume: 0.2 });
      playTone({ type: 'sine', from: 2850, to: 2400, seconds: 0.25, volume: 0.1 });
    },
    /** A soft thud and glove squeak for a keeper catch or parry. */
    playKeeperSave() {
      if (!ensureAudioContext()) return;
      playTone({ type: 'sine', from: 110, to: 60, seconds: 0.14, volume: 0.3 });
      playNoiseBurst({ seconds: 0.18, volume: 0.14, from: 500, to: 1600 });
    },
    /** The crowd erupting: a noise swell plus rising voices for a goal. */
    playGoalCheer() {
      if (!ensureAudioContext()) return;
      playNoiseBurst({ seconds: 1.8, volume: 0.4, from: 500, to: 1400 });
      playNoiseBurst({ seconds: 1.2, volume: 0.25, from: 900, to: 2000, delay: 0.15 });
      [523, 659, 784].forEach((note, index) => {
        playTone({ type: 'triangle', from: note, seconds: 0.5, volume: 0.08, delay: index * 0.09 });
      });
    },
    /** A low crowd murmur swell for a near miss off the post. */
    playCrowdGroan() {
      if (!ensureAudioContext()) return;
      playNoiseBurst({ seconds: 0.9, volume: 0.18, from: 800, to: 350 });
    },
  };
}
