// The Patterns tab: the saved patterns, the editor and its buttons.

import { createSliders } from './controls.js';
import { PatternEditor } from './pattern-editor.js';
import { MAX_STEP_MS, MIN_STEP_MS, PatternLibrary, copyOf, durationOf, newPattern, shapeOf } from './patterns.js';
import { createPicture } from './svg.js';

const USUAL_MAX_STEP_MS = 3000; // The length slider only goes further for steps that already do.
const STEP = [
  { name: 'ms', label: 'Length', min: MIN_STEP_MS, max: USUAL_MAX_STEP_MS, step: 10, unit: ' ms' },
  { name: 'odds', label: 'Odds', min: 0, max: 100, unit: '%' },
  { name: 'evens', label: 'Evens', min: 0, max: 100, unit: '%' },
];
const PREVIEW = { width: 190, height: 32 };

const $ = (id) => document.getElementById(id);

// Fires "play" when a pattern is chosen to play, and "edit" after every change to its steps.
export class PatternPage extends EventTarget {
  #library = new PatternLibrary();
  #editor = new PatternEditor($('pattern-canvas'));
  #pattern; // The open pattern as last saved. The editor holds the current steps.
  #stepSliders;
  #say;

  // say(text, isProblem) shows a message, saveFile(name, text) hands over a file, and
  // storageName says where patterns are kept.
  constructor({ say, saveFile, storageName }) {
    super();
    this.#say = say;
    this.#stepSliders = createSliders($('step-sliders'), STEP, (name, value) => this.#editor.update({ [name]: value }));
    this.#setUpEditing();
    this.#setUpLibrary(storageName);
    this.#setUpFiles(saveFile);
    this.#open(this.#library.all[0] ?? newPattern());
  }

  get steps() { return this.#editor.steps; }

  // playheadMs: how long the pattern has been playing, or null to hide the marker.
  draw(playheadMs) {
    this.#editor.playheadMs = playheadMs;
    this.#editor.draw();
  }

  #setUpEditing() {
    const editor = this.#editor;
    editor.addEventListener('select', () => this.#showStep());
    editor.addEventListener('change', () => {
      this.#showStep();
      this.dispatchEvent(new Event('edit'));
    });
    for (const { input } of Object.values(this.#stepSliders)) {
      for (const type of ['pointerdown', 'keydown']) input.addEventListener(type, () => editor.remember());
    }
    $('step-glide').addEventListener('change', ({ target }) => {
      editor.remember();
      editor.update({ glide: target.checked });
    });
    $('previous-step').addEventListener('click', () => editor.select(editor.selected - 1));
    $('next-step').addEventListener('click', () => editor.select(editor.selected + 1));
    $('add-step').addEventListener('click', () => editor.addStep());
    $('delete-step').addEventListener('click', () => editor.deleteStep());
    $('undo').addEventListener('click', () => editor.undo());
  }

  #setUpLibrary(storageName) {
    $('play-pattern').addEventListener('click', () => this.#play());
    $('new-pattern').addEventListener('click', () => {
      this.#open(newPattern());
      this.#play();
    });
    $('save-pattern').addEventListener('click', () => {
      this.#pattern = this.#edited();
      this.#library.save(this.#pattern);
      $('pattern-name').value = this.#pattern.name;
      this.#showSaved();
      this.#say(`Saved "${this.#pattern.name}" in ${storageName}.`);
    });
    $('copy-pattern').addEventListener('click', () => {
      const original = this.#edited();
      const copy = { ...original, id: crypto.randomUUID(), name: `${original.name} copy`.slice(0, 40) };
      this.#library.save(copy);
      this.#open(copy);
      this.#say(`You are now editing "${copy.name}".`);
    });
    $('delete-pattern').addEventListener('click', () => {
      if (!confirm(`Delete "${this.#pattern.name}"?`)) return;
      this.#library.remove(this.#pattern.id);
      this.#open(this.#library.all[0] ?? newPattern());
    });
  }

  #setUpFiles(saveFile) {
    $('export-patterns').addEventListener('click', () => saveFile('led-patterns.json', this.#library.toFile()));
    $('import-patterns').addEventListener('click', () => $('import-file').click());
    $('import-file').addEventListener('change', async ({ target }) => {
      const [file] = target.files;
      if (!file) return;
      try {
        const count = this.#library.addFromFile(await file.text());
        this.#showSaved();
        this.#say(`Added ${count} pattern${count === 1 ? '' : 's'}.`);
      } catch (error) {
        this.#say(`Could not import: ${error.message}`, true);
      } finally {
        target.value = ''; // Lets the same file be chosen again.
      }
    });
  }

  #open(pattern) {
    this.#pattern = copyOf(pattern);
    $('pattern-name').value = pattern.name;
    this.#editor.open(pattern.steps);
    this.#showSaved();
  }

  #play() { this.dispatchEvent(new Event('play')); }

  // The pattern as it is in the editor, saved or not.
  #edited() {
    return { ...this.#pattern, name: $('pattern-name').value.trim() || 'Unnamed', steps: copyOf(this.steps) };
  }

  #showStep() {
    const { step, steps, selected, canAdd, canUndo } = this.#editor;
    $('step-title').textContent = `Step ${selected + 1} of ${steps.length}`;
    this.#stepSliders.ms.input.max = Math.min(MAX_STEP_MS, Math.max(USUAL_MAX_STEP_MS, step.ms));
    for (const [name, slider] of Object.entries(this.#stepSliders)) slider.value = step[name];
    $('step-glide').checked = step.glide;
    $('add-step').disabled = !canAdd;
    $('delete-step').disabled = steps.length === 1;
    $('undo').disabled = !canUndo;
  }

  #showSaved() {
    $('saved-patterns').replaceChildren(...this.#library.all.map((pattern) => this.#createListItem(pattern)));
    $('delete-pattern').disabled = !this.#library.all.some(({ id }) => id === this.#pattern.id);
  }

  #createListItem(pattern) {
    const name = Object.assign(document.createElement('span'), { textContent: pattern.name });
    const seconds = +(durationOf(pattern.steps) / 1000).toFixed(1);
    name.append(Object.assign(document.createElement('small'), { textContent: `${seconds} seconds` }));

    const button = Object.assign(document.createElement('button'), { className: 'pattern' });
    button.append(name, createPicture('0 0 190 76', [
      { d: shapeOf(pattern.steps, 'odds', { ...PREVIEW, top: 4 }), className: 'shape-odds' },
      { d: shapeOf(pattern.steps, 'evens', { ...PREVIEW, top: 40 }), className: 'shape-evens' },
    ]));
    button.setAttribute('aria-current', pattern.id === this.#pattern.id);
    button.addEventListener('click', () => {
      this.#open(pattern);
      this.#play();
    });

    const item = document.createElement('li');
    item.append(button);
    return item;
  }
}
