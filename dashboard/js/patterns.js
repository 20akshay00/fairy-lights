// What a pattern is, and where saved ones are kept. A step is {ms, odds, evens, glide}.

export const MAX_STEPS = 48;
export const MIN_STEP_MS = 20;
export const MAX_STEP_MS = 10000;
const STORAGE_KEY = 'led-light.patterns';

const step = (ms, odds, evens, glide = false) => ({ ms, odds, evens, glide });

const STARTERS = [
  { id: 'starter-breathe', name: 'Breathe', steps: [step(1800, 5, 5, true), step(1800, 90, 90, true)] },
  { id: 'starter-heartbeat', name: 'Heartbeat', steps: [step(90, 100, 100, true), step(160, 10, 10, true), step(90, 80, 80, true), step(760, 5, 5)] },
  { id: 'starter-sway', name: 'Sway', steps: [step(900, 100, 0, true), step(900, 0, 100, true)] },
];

export const newPattern = () => ({
  id: crypto.randomUUID(),
  name: 'New pattern',
  steps: [step(500, 100, 0), step(500, 0, 100), step(500, 100, 0), step(500, 0, 100)],
});

export const copyOf = (value) => structuredClone(value);
export const durationOf = (steps) => steps.reduce((total, { ms }) => total + ms, 0);

export function levelsAt(steps, ms) {
  let left = ms % durationOf(steps);
  for (const [index, current] of steps.entries()) {
    if (left >= current.ms) {
      left -= current.ms;
      continue;
    }
    if (!current.glide) return current;
    const next = steps[(index + 1) % steps.length];
    const between = (from, to) => from + (to - from) * (left / current.ms);
    return { odds: between(current.odds, next.odds), evens: between(current.evens, next.evens) };
  }
  return steps[0];
}

// An SVG path of one lane's brightness over a repeat.
export function shapeOf(steps, lane, { width, height, top = 0 }) {
  const y = (level) => top + height * (1 - level / 100);
  let elapsed = 0;
  const x = () => ((elapsed / durationOf(steps)) * width).toFixed(1);
  const outline = steps.map((current, index) => {
    const next = steps[(index + 1) % steps.length];
    const start = `L${x()} ${y(current[lane])}`;
    elapsed += current.ms;
    return `${start}L${x()} ${y((current.glide ? next : current)[lane])}`;
  });
  return `M0 ${top + height}${outline.join('')}L${width} ${top + height}Z`;
}

export const toCommands = (steps) => [
  'pattern new',
  ...steps.map(({ ms, odds, evens, glide }) => `step ${ms} ${odds} ${evens} ${glide ? 'glide' : 'hold'}`),
  `pattern done ${steps.length}`,
];

// Returns a clean copy, or throws if the data is not a usable pattern.
export function checkPattern(data) {
  const wholeNumber = (value, min, max) => {
    if (typeof value !== 'number' || !(value >= min && value <= max)) throw new Error('A pattern has an invalid step.');
    return Math.round(value);
  };
  if (typeof data?.name !== 'string' || !Array.isArray(data.steps)) throw new Error('This is not a pattern file.');
  if (data.steps.length < 1 || data.steps.length > MAX_STEPS) throw new Error(`Patterns need 1 to ${MAX_STEPS} steps.`);
  return {
    id: typeof data.id === 'string' ? data.id : crypto.randomUUID(),
    name: data.name.trim().slice(0, 40) || 'Unnamed',
    steps: data.steps.map((s) => step(wholeNumber(s?.ms, MIN_STEP_MS, MAX_STEP_MS), wholeNumber(s.odds, 0, 100), wholeNumber(s.evens, 0, 100), s.glide === true)),
  };
}

// Saved patterns, kept in this browser.
export class PatternLibrary {
  #patterns;

  constructor(storage = localStorage) {
    this.storage = storage;
    try {
      this.#patterns = JSON.parse(storage.getItem(STORAGE_KEY)).map(checkPattern);
    } catch {
      this.#patterns = copyOf(STARTERS); // First visit, or unreadable data.
    }
  }

  get all() { return this.#patterns; }

  save(pattern) {
    const clean = checkPattern(copyOf(pattern));
    const index = this.#patterns.findIndex(({ id }) => id === clean.id);
    if (index >= 0) this.#patterns[index] = clean;
    else this.#patterns.push(clean);
    this.#store();
  }

  remove(id) {
    this.#patterns = this.#patterns.filter((pattern) => pattern.id !== id);
    this.#store();
  }

  toFile() { return JSON.stringify({ patterns: this.#patterns }, null, 2); }

  // Adds a file's patterns as new ones, so nothing saved is overwritten. Returns how many.
  addFromFile(text) {
    const { patterns } = JSON.parse(text);
    if (!Array.isArray(patterns)) throw new Error('This is not a pattern file.');
    const added = patterns.map((data) => ({ ...checkPattern(data), id: crypto.randomUUID() }));
    this.#patterns.push(...added);
    this.#store();
    return added.length;
  }

  #store() { this.storage.setItem(STORAGE_KEY, JSON.stringify(this.#patterns)); }
}
