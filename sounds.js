// Звуки синтезируются на лету. Выбраны варианты «Мягкий спуск» и «Колокольчик» из sounds-demo.html.
const SOUNDS = {
  expense: tone => {
    tone(0, 523, 0.22, { type: 'triangle', gain: 0.35 });
    tone(0.14, 349, 0.45, { type: 'triangle', gain: 0.35 });
  },
  income: tone => {
    tone(0, 1568, 1.2, { gain: 0.28 });
    tone(0, 3136, 0.5, { gain: 0.08 });
    tone(0.12, 2093, 1.1, { gain: 0.18 });
  }
};

let audio, audioOut;

// Вызывать из обработчика нажатия, иначе браузер не даст включить звук.
function playSound(name, delay = 0) {
  if (!SOUNDS[name] || !window.AudioContext) return;
  if (!audio) {
    audio = new AudioContext();
    audioOut = audio.createDynamicsCompressor();
    audioOut.connect(audio.destination);
  }
  audio.resume();
  const start = audio.currentTime + 0.03 + delay;

  SOUNDS[name]((at, freq, length, { type = 'sine', gain = 0.3 } = {}) => {
    const volume = audio.createGain();
    volume.gain.setValueAtTime(0.0001, start + at);
    volume.gain.exponentialRampToValueAtTime(gain, start + at + 0.005);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + at + length);
    volume.connect(audioOut);
    const osc = audio.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    osc.connect(volume);
    osc.start(start + at);
    osc.stop(start + at + length + 0.02);
  });
}
