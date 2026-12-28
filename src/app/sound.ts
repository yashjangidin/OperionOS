// Two short sounds, made by the browser itself: no files to load.
const TUNES = { task: [[659, 0], [988, 0.11]], reminder: [[784, 0], [1047, 0.16], [1319, 0.32], [1047, 0.62], [1319, 0.78]] };
let audio: AudioContext | undefined;

// A browser allows sound only after the first press on the page.
function wake() {
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") void audio.resume().catch(() => undefined);
  } catch {
    // No sound on this device.
  }
}
for (const kind of ["pointerup", "keydown"]) window.addEventListener(kind, wake, { passive: true });

export function chime(tune: keyof typeof TUNES) {
  if (audio?.state !== "running") return;
  for (const [pitch, wait] of TUNES[tune]) {
    const start = audio.currentTime + 0.02 + wait;
    const tone = audio.createOscillator();
    const loud = audio.createGain();
    tone.type = "triangle";
    tone.frequency.value = pitch;
    loud.gain.setValueAtTime(0.0001, start);
    loud.gain.exponentialRampToValueAtTime(0.22, start + 0.015);
    loud.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);
    tone.connect(loud).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.6);
  }
}

// The watcher: a rumble, two beats of a heart, wind, and two notes that do not fit together.
export function dread() {
  if (audio?.state !== "running") return;
  const from = audio.currentTime + 0.05;
  const all = audio.createGain();
  const soft = audio.createDynamicsCompressor(); // never louder than the other sounds
  all.gain.setValueAtTime(0.0001, from);
  all.gain.exponentialRampToValueAtTime(0.5, from + 1.4);
  all.gain.setValueAtTime(0.5, from + 4.2);
  all.gain.exponentialRampToValueAtTime(0.0001, from + 7);
  const volume = audio.createGain();
  volume.gain.value = 0.55; // it comes unasked, and people wear headphones
  all.connect(soft).connect(volume).connect(audio.destination);
  const tone = (type: OscillatorType, pitch: number, to: number, loud: number) => {
    const source = audio!.createOscillator();
    const level = audio!.createGain();
    source.type = type;
    source.frequency.setValueAtTime(pitch, from);
    source.frequency.exponentialRampToValueAtTime(to, from + 6);
    level.gain.value = loud;
    source.connect(level).connect(all);
    source.start(from);
    source.stop(from + 7);
  };
  // The octave above lets small speakers, which cannot play the rumble, tell it too.
  tone("sawtooth", 55, 41, 0.12);
  tone("triangle", 110, 82, 0.3);
  tone("sine", 311, 370, 0.07);
  tone("sine", 330, 349, 0.07);
  for (const wait of [1.3, 1.62, 2.7, 3.02, 4.1, 4.42]) {
    const beat = audio.createOscillator();
    const level = audio.createGain();
    beat.frequency.setValueAtTime(130, from + wait);
    beat.frequency.exponentialRampToValueAtTime(45, from + wait + 0.16);
    level.gain.setValueAtTime(0.9, from + wait);
    level.gain.exponentialRampToValueAtTime(0.0001, from + wait + 0.28);
    beat.connect(level).connect(soft);
    beat.start(from + wait);
    beat.stop(from + wait + 0.3);
  }
  const wind = audio.createBufferSource();
  const buffer = audio.createBuffer(1, audio.sampleRate * 7, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;
  const pipe = audio.createBiquadFilter();
  const level = audio.createGain();
  pipe.type = "bandpass";
  pipe.Q.value = 7;
  pipe.frequency.setValueAtTime(260, from);
  pipe.frequency.exponentialRampToValueAtTime(900, from + 3);
  pipe.frequency.exponentialRampToValueAtTime(220, from + 6.5);
  level.gain.value = 0.5;
  wind.buffer = buffer;
  wind.connect(pipe).connect(level).connect(all);
  wind.start(from);
}
