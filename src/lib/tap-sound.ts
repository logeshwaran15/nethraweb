/** Short, quiet tones for the shop: menu taps and a placed order. */
const TUNES: Record<string, number[]> = {
  "/": [523, 784], // Home: rising two notes
  "/categories": [659, 880, 1047], // Shop: quick sparkle
  "/cart": [988, 1319], // Cart: coin-like
  "/orders": [587, 494], // Orders: falling
  "/account": [440, 554], // Account: soft
};

let audio: AudioContext | null = null;

function play(notes: number[], gap: number, length: number, loudness: number) {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    notes.forEach((pitch, i) => {
      const tone = audio!.createOscillator();
      const volume = audio!.createGain();
      const start = audio!.currentTime + i * gap;
      tone.type = "sine";
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(loudness, start);
      volume.gain.exponentialRampToValueAtTime(0.001, start + length);
      tone.connect(volume).connect(audio!.destination);
      tone.start(start);
      tone.stop(start + length + 0.01);
    });
  } catch {
    // no sound support: everything works the same without it
  }
}

export function playTapSound(menu: string) {
  const notes = TUNES[menu];
  if (notes) play(notes, 0.07, 0.12, 0.12);
}

/** A little fanfare when an order has been placed. */
export function playOrderSound() {
  play([523, 659, 784, 1047, 784, 1047], 0.13, 0.35, 0.18);
}
