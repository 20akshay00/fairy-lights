// Listens to a quiet room, then works out below which loudness sound is only noise.

const SECONDS = 6;
const SETTLING_MS = 1000; // Skips the sound of pressing the button.
const FEWEST_READINGS = 40;
const USUAL_PEAK = 0.95; // The loudest 5% are single spikes, which would set the limits too high.
const SAFETY_MARGIN = 1.5;

export class RoomTuner {
  #readings = null; // An array while listening.
  #startedAt = 0;

  get isListening() { return this.#readings !== null; }

  // reading: {bass, treble}. Ignored unless listening.
  add(reading) {
    if (this.isListening && performance.now() - this.#startedAt > SETTLING_MS) this.#readings.push(reading);
  }

  // Calls onCountdown(secondsLeft) each second. Resolves to {bass, treble} limits in mV,
  // or to null if the readings stopped.
  async listen(onCountdown) {
    this.#readings = [];
    this.#startedAt = performance.now();
    for (let left = SECONDS; left > 0; left--) {
      onCountdown(left);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    const readings = this.#readings;
    this.#readings = null;
    if (readings.length < FEWEST_READINGS) return null;
    return { bass: limitAbove(readings.map(({ bass }) => bass)), treble: limitAbove(readings.map(({ treble }) => treble)) };
  }
}

function limitAbove(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * USUAL_PEAK)] * SAFETY_MARGIN;
}
