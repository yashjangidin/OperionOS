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
